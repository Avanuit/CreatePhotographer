// ─── Trazados vectoriales ──────────────────────────────────────────────────
// Un trazado es una lista de subtrazados { closed, pts:[{x,y, ix,iy, ox,oy}] }
// con manejadores absolutos (i = entrada, o = salida). Los usan la pluma, las
// capas de forma, el texto en trazado y el panel Trazados.

const Paths = (() => {
  let list = [], activeId = null, seq = 0;
  let sel = new Set();          // puntos seleccionados (objetos)
  let cur = null;               // subtrazado abierto que se está dibujando
  let drag = null, rubber = null;

  const P = (x, y) => ({ x, y, ix: x, iy: y, ox: x, oy: y });
  const jc = o => JSON.parse(JSON.stringify(o));

  // ── Geometría ─────────────────────────────────────────────────────────────
  function trace(c, subs) {
    subs.forEach(s => { const p = s.pts; if (!p.length) return; c.moveTo(p[0].x, p[0].y); for (let i = 1; i < p.length; i++) c.bezierCurveTo(p[i - 1].ox, p[i - 1].oy, p[i].ix, p[i].iy, p[i].x, p[i].y); if (s.closed && p.length > 1) { const a = p.at(-1), b = p[0]; c.bezierCurveTo(a.ox, a.oy, b.ix, b.iy, b.x, b.y); c.closePath(); } });
  }
  const bez = (a, b, t) => { const i = 1 - t, A = i * i * i, B = 3 * i * i * t, C = 3 * i * t * t, D = t * t * t; return { x: A * a.x + B * a.ox + C * b.ix + D * b.x, y: A * a.y + B * a.oy + C * b.iy + D * b.y }; };
  const segs = s => s.pts.map((p, i) => [p, s.pts[i + 1] || (s.closed && s.pts.length > 1 ? s.pts[0] : null)]).filter(x => x[1]);
  // polilíneas (una por subtrazado)
  function flattenSub(s) { if (!s.pts.length) return []; const o = [{ x: s.pts[0].x, y: s.pts[0].y }]; segs(s).forEach(([a, b]) => { const line = a.ox === a.x && a.oy === a.y && b.ix === b.x && b.iy === b.y, n = line ? 1 : Math.max(6, Math.min(80, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4 + Math.hypot(a.ox - a.x, a.oy - a.y) / 6 + Math.hypot(b.ix - b.x, b.iy - b.y) / 6))); for (let k = 1; k <= n; k++) o.push(bez(a, b, k / n)); }); return o; }
  function flatten(subs) { return subs.flatMap(flattenSub); }
  function pointAt(poly, d) { if (d < 0) return null; for (let i = 1; i < poly.length; i++) { const a = poly[i - 1], b = poly[i], l = Math.hypot(b.x - a.x, b.y - a.y); if (d <= l && l) return { x: a.x + (b.x - a.x) * d / l, y: a.y + (b.y - a.y) * d / l, a: Math.atan2(b.y - a.y, b.x - a.x) }; d -= l; } return null; }
  function bounds(subs) { const f = flatten(subs); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; f.forEach(p => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }); return f.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 }; }
  function mapSub(s, fn) { s.pts.forEach(p => { const a = fn(p.x, p.y), i = fn(p.ix, p.iy), o = fn(p.ox, p.oy); Object.assign(p, { x: a.x, y: a.y, ix: i.x, iy: i.y, ox: o.x, oy: o.y }); }); }

  // ── Formas ────────────────────────────────────────────────────────────────
  const K = 0.5522847498, sub = (pts, closed = true) => ({ closed, pts }), poly = a => sub(a.map(([x, y]) => P(x, y)));
  const curve = a => sub(a.map(([x, y, ix = x, iy = y, ox = x, oy = y]) => ({ x, y, ix, iy, ox, oy })));
  function ellipse(cx, cy, rx, ry) { const a = rx * K, b = ry * K; return curve([[cx, cy - ry, cx - a, cy - ry, cx + a, cy - ry], [cx + rx, cy, cx + rx, cy - b, cx + rx, cy + b], [cx, cy + ry, cx + a, cy + ry, cx - a, cy + ry], [cx - rx, cy, cx - rx, cy + b, cx - rx, cy - b]]); }
  function rounded(x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); const k = r * (1 - K), X = x + w, Y = y + h; return curve([[x + r, y, x + k, y], [X - r, y, X - r, y, X - k, y], [X, y + r, X, y + k], [X, Y - r, X, Y - r, X, Y - k], [X - r, Y, X - k, Y], [x + r, Y, x + r, Y, x + k, Y], [x, Y - r, x, Y - k], [x, y + r, x, y + r, x, y + k]]); }
  function shape(type, x, y, w, h, o) {
    const cx = x + w / 2, cy = y + h / 2, u = (a, b) => [x + w * a, y + h * b], ring = (n, f) => poly(Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI * 2 / n, k = f ? f(i) : 1; return [cx + Math.cos(a) * w / 2 * k, cy + Math.sin(a) * h / 2 * k]; }));
    const C = (...a) => a.map(([px, py, ix = px, iy = py, ox = px, oy = py]) => [...u(px, py), ...u(ix, iy), ...u(ox, oy)]);
    switch (type) {
      case 'rounded': return [rounded(x, y, w, h, o.radius)];
      case 'ellipse': return [ellipse(cx, cy, w / 2, h / 2)];
      case 'triangle': return [poly([u(.5, 0), u(1, 1), u(0, 1)])];
      case 'polygon': return [ring(o.sides)];
      case 'star': return [ring(o.sides * 2, i => i % 2 ? 0.45 : 1)];
      case 'ring': return [ellipse(cx, cy, w / 2, h / 2), ellipse(cx, cy, w * 0.3, h * 0.3)];
      case 'heart': return [curve(C([.5, .25, .5, .08, .5, .08], [.25, 0, .38, 0, .1, 0], [0, .3, 0, .13, 0, .6], [.5, 1, .35, .8, .65, .8], [1, .3, 1, .6, 1, .13], [.75, 0, .9, 0, .62, 0]))];
      case 'drop': return [curve(C([.5, 0, .5, 0, .58, .22], [1, .65, 1, .48, 1, .85], [.5, 1, .78, 1, .22, 1], [0, .65, 0, .85, 0, .48], [.5, 0, .42, .22, .5, 0]))];
      case 'bubble': return [curve(C([.1, 0, .04, 0], [.9, 0, .9, 0, .96, 0], [1, .1, 1, .04], [1, .65, 1, .65, 1, .71], [.9, .75, .96, .75], [.45, .75], [.2, 1], [.25, .75], [.1, .75, .1, .75, .04, .75], [0, .65, 0, .71], [0, .1, 0, .1, 0, .04]))];
      case 'cross': return [poly([u(.33, 0), u(.67, 0), u(.67, .33), u(1, .33), u(1, .67), u(.67, .67), u(.67, 1), u(.33, 1), u(.33, .67), u(0, .67), u(0, .33), u(.33, .33)])];
      case 'bolt': return [poly([u(.6, 0), u(.1, .58), u(.45, .58), u(.35, 1), u(.9, .38), u(.55, .38)])];
      case 'moon': return [curve(C([.7, 0, .7, 0, .3, 0], [0, .5, 0, .22, 0, .78], [.7, 1, .3, 1, .5, .92], [.4, .5, .4, .72, .4, .28], [.7, 0, .5, .08, .7, 0]))];
      case 'check': return [poly([u(0, .55), u(.15, .4), u(.38, .63), u(.85, .1), u(1, .25), u(.38, .93)])];
      default: return [poly([u(0, 0), u(1, 0), u(1, 1), u(0, 1)])];
    }
  }
  const line = (a, b) => sub([P(a.x, a.y), P(b.x, b.y)], false);

  // ── De puntos sueltos a curvas ────────────────────────────────────────────
  function rdp(p, eps) { if (p.length < 3) return p; const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const st = [[0, p.length - 1]]; while (st.length) { const [a, b] = st.pop(), A = p[a], B = p[b], l = Math.hypot(B.x - A.x, B.y - A.y); let m = 0, k = -1; for (let i = a + 1; i < b; i++) { const d = l ? Math.abs((B.x - A.x) * (A.y - p[i].y) - (A.x - p[i].x) * (B.y - A.y)) / l : Math.hypot(p[i].x - A.x, p[i].y - A.y); if (d > m) { m = d; k = i; } } if (m > eps) { keep[k] = 1; st.push([a, k], [k, b]); } } return p.filter((_, i) => keep[i]); }
  function fit(points, closed, eps = 1.2) {
    let p = points; if (closed) { let far = 0, m = -1; p.forEach((q, i) => { const d = Math.hypot(q.x - p[0].x, q.y - p[0].y); if (d > m) { m = d; far = i; } }); p = [...rdp(p.slice(0, far + 1), eps).slice(0, -1), ...rdp([...p.slice(far), p[0]], eps).slice(0, -1)]; } else p = rdp(p, eps);
    const n = p.length; return sub(p.map((q, i) => {
      const a = p[i - 1] || (closed ? p[n - 1] : null), b = p[i + 1] || (closed ? p[0] : null), o = P(q.x, q.y); if (!a || !b) return o;
      const la = Math.hypot(q.x - a.x, q.y - a.y), lb = Math.hypot(b.x - q.x, b.y - q.y), dot = ((q.x - a.x) * (b.x - q.x) + (q.y - a.y) * (b.y - q.y)) / (la * lb || 1); if (dot < 0.35) return o;   // esquina
      const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1; return { ...o, ix: q.x - tx / l * la / 3, iy: q.y - ty / l * la / 3, ox: q.x + tx / l * lb / 3, oy: q.y + ty / l * lb / 3 };
    }), closed);
  }
  // contornos de la selección → trazado
  function fromSelection() {
    if (!Selection.has()) return UI.toast('No hay ninguna selección');
    const m = Selection.getMask(), w = m.width, h = m.height, d = m.getContext('2d').getImageData(0, 0, w, h).data, on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] >= 128, next = new Map(), W = w + 1;
    const add = (x0, y0, x1, y1) => { const k = y0 * W + x0; if (!next.has(k)) next.set(k, []); next.get(k).push(y1 * W + x1); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) { if (!on(x, y - 1)) add(x, y, x + 1, y); if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1); if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1); if (!on(x - 1, y)) add(x, y + 1, x, y); }
    const subs = []; while (next.size) { const s = next.keys().next().value, p = []; let k = s; do { p.push({ x: k % W, y: (k / W) | 0 }); const a = next.get(k); if (!a) break; const n = a.pop(); if (!a.length) next.delete(k); k = n; } while (k !== s); if (p.length > 3) subs.push(fit(p, true, 1.1)); }
    create('Trazado de selección', subs.filter(s => s.pts.length > 2)); Layers.commit('Crear trazado de la selección');
  }

  // ── Lista y estado ────────────────────────────────────────────────────────
  const get = id => list.find(p => p.id === id);
  function create(name, subs = []) { const p = { id: ++seq, name, subs }; list.push(p); activeId = p.id; sel.clear(); cur = null; UI.renderPaths?.(); return p; }
  function target(make) {
    const a = get(activeId); if (a) return a.subs;
    const l = Layers.getActive(); if (l?.vector) return l.vector.paths;
    if (!make) return null; const w = list.find(p => p.name === 'Trazado en uso'); if (w) { activeId = w.id; UI.renderPaths?.(); return w.subs; } return create('Trazado en uso').subs;
  }
  const isShape = () => !get(activeId) && !!Layers.getActive()?.vector;
  function changed(label) { if (isShape()) { Layers.render(Layers.getActive()); Canvas.composite(); } if (label) Layers.commit(label); }
  function getState() { return { list: jc(list), activeId, seq }; }
  function setState(s) { list = jc(s?.list || []); activeId = s?.activeId ?? null; seq = s?.seq || list.length; sel.clear(); cur = null; drag = null; UI.renderPaths?.(); }
  function reset() { setState(null); }
  function mapAll(fn) { list.forEach(p => p.subs.forEach(s => mapSub(s, fn))); }
  function deselect() { if (activeId == null && !cur) return; activeId = null; sel.clear(); cur = null; UI.renderPaths?.(); }
  function activate(id) { activeId = id; sel.clear(); cur = null; UI.renderPaths?.(); }
  function remove(id = activeId) { list = list.filter(p => p.id !== id); if (activeId === id) activeId = null; sel.clear(); cur = null; Layers.commit('Eliminar trazado'); UI.renderPaths?.(); }
  function current() { const s = target(); return s && s.length ? s : (UI.toast('No hay ningún trazado activo'), null); }
  function toSelection(mode = 'new', feather = 0) { const s = current(); if (s) Selection.combine(c => { c.beginPath(); trace(c, s); c.fill('evenodd'); }, mode, feather); }
  function fillPath(color) { const s = current(); if (!s || !Layers.paintable()) return; const t = Layers.getEditCanvas(); Selection.apply(t, c => { c.save(); c.globalCompositeOperation = 'source-over'; c.beginPath(); trace(c, s); c.fillStyle = color; c.fill('evenodd'); c.restore(); }); Layers.markEdited(); Canvas.composite(); Layers.commit('Rellenar trazado'); }
  function strokePath() {
    const s = current(); if (!s || !Layers.paintable()) return; const t = Tools.getTool(), tool = ['brush', 'pencil', 'eraser', 'dodge', 'burn', 'smudge', 'blur', 'sharpen', 'clone'].includes(t) ? t : 'brush';
    s.forEach(q => { const p = flattenSub(q); if (p.length < 2) return; if (!Brush.begin(Tools.kindOf(tool), p[0].x, p[0].y, { ...Tools.opts, color: ColorWheel.getFgColor(), smoothing: 0 })) return; p.forEach(a => Brush.move(a.x, a.y, 1)); Brush.end(); });
    Canvas.composite(); Layers.commit('Contornear trazado');
  }
  function toShape() { const s = current(); if (!s || isShape()) return; const c = jc(s); activeId = null; Layers.addVector({ paths: c, fill: ColorWheel.getFgColor(), stroke: null, width: 4 }, 'Forma'); Layers.commit('Forma desde trazado'); UI.renderPaths?.(); }

  // ── Edición con el ratón ──────────────────────────────────────────────────
  const D = (p, x, y) => Math.hypot(p.x - x, p.y - y);
  function hit(p, tol) {
    const subs = target(); if (!subs) return null;
    for (const s of subs) for (const q of s.pts) if (sel.has(q)) { if ((q.ox !== q.x || q.oy !== q.y) && Math.hypot(q.ox - p.x, q.oy - p.y) < tol) return { s, q, h: 'o' }; if ((q.ix !== q.x || q.iy !== q.y) && Math.hypot(q.ix - p.x, q.iy - p.y) < tol) return { s, q, h: 'i' }; }
    for (const s of subs) for (const q of s.pts) if (D(q, p.x, p.y) < tol) return { s, q };
    for (const s of subs) for (const [a, b] of segs(s)) for (let t = 0.02; t < 1; t += 0.02) if (D(bez(a, b, t), p.x, p.y) < tol) return { s, a, b, t };
    return null;
  }
  function split(s, a, b, t) {
    const L = (p, q) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }), p1 = { x: a.ox, y: a.oy }, p2 = { x: b.ix, y: b.iy }, q0 = L(a, p1), q1 = L(p1, p2), q2 = L(p2, b), r0 = L(q0, q1), r1 = L(q1, q2), m = L(r0, r1);
    a.ox = q0.x; a.oy = q0.y; b.ix = q2.x; b.iy = q2.y; const n = { x: m.x, y: m.y, ix: r0.x, iy: r0.y, ox: r1.x, oy: r1.y }; s.pts.splice(s.pts.indexOf(a) + 1, 0, n); return n;
  }
  function down(tool, e, p) {
    const tol = 7 / Canvas.getZoom(), o = Tools.opts;
    if (tool === 'freepen') { drag = { k: 'free', pts: [p] }; return; }
    if (tool === 'pen' && !(e.ctrlKey || e.metaKey)) {
      if (!cur) {
        const h = hit(p, tol);
        if (h && h.q && !h.h) { const ends = !h.s.closed && (h.q === h.s.pts.at(-1) || h.q === h.s.pts[0]); if (ends) { if (h.q === h.s.pts[0]) { h.s.pts.reverse(); h.s.pts.forEach(q => { [q.ix, q.iy, q.ox, q.oy] = [q.ox, q.oy, q.ix, q.iy]; }); } cur = h.s; sel = new Set([h.q]); return; } removePoint(h.s, h.q); changed('Eliminar punto de ancla'); return; }
        if (h && h.a) { sel = new Set([split(h.s, h.a, h.b, h.t)]); changed('Añadir punto de ancla'); return; }
        let subs;
        if (o.penMode === 'shape' && !isShape()) { activeId = null; subs = Layers.addVector({ paths: [], fill: o.shapeFill ? ColorWheel.getFgColor() : null, stroke: o.shapeStroke || !o.shapeFill ? ColorWheel.getBgColor() : null, width: o.strokeWidth }, 'Forma').vector.paths; } else subs = target(true);
        cur = sub([], false); subs.push(cur);
      } else if (cur.pts.length > 2 && D(cur.pts[0], p.x, p.y) < tol) { cur.closed = true; const q = cur.pts[0]; drag = { k: 'close', q }; return; }
      const prev = cur.pts.at(-1), at = e.shiftKey && prev ? snap45(prev, p) : p, q = P(at.x, at.y); cur.pts.push(q); sel = new Set([q]); drag = { k: 'new', q }; changed(); return;
    }
    const h = hit(p, tol);
    if (!h) { sel.clear(); if (tool !== 'convert') drag = { k: 'box', x0: p.x, y0: p.y, x: p.x, y: p.y }; return; }
    if (tool === 'convert') {
      if (h.h) { drag = { k: 'handle', ...h, free: true }; return; }
      if (h.q) { const q = h.q, corner = q.ox === q.x && q.oy === q.y && q.ix === q.x && q.iy === q.y; sel = new Set([q]); if (!corner) { q.ix = q.ox = q.x; q.iy = q.oy = q.y; } drag = { k: 'new', q, label: 'Convertir punto de ancla' }; changed(); } return;
    }
    if (tool === 'pathselect' || (h.a && tool === 'direct' && e.altKey)) { if (!e.shiftKey && !h.s.pts.every(q => sel.has(q))) sel.clear(); if (e.altKey) { const c = jc(h.s); target().push(c); h.s = c; sel.clear(); } h.s.pts.forEach(q => sel.add(q)); drag = { k: 'points', last: p }; return; }
    if (h.h) { drag = { k: 'handle', ...h, free: e.altKey }; return; }
    if (h.q) { if (e.shiftKey) sel.has(h.q) ? sel.delete(h.q) : sel.add(h.q); else if (!sel.has(h.q)) sel = new Set([h.q]); drag = { k: 'points', last: p }; } else { sel = new Set([h.a, h.b]); drag = { k: 'points', last: p }; }
  }
  function snap45(a, p) { const an = Math.round(Math.atan2(p.y - a.y, p.x - a.x) / (Math.PI / 4)) * Math.PI / 4, l = Math.hypot(p.x - a.x, p.y - a.y); return { x: a.x + Math.cos(an) * l, y: a.y + Math.sin(an) * l }; }
  function move(e, p) {
    if (!drag) return; drag.moved = true;
    if (drag.k === 'free') { drag.pts.push(p); return; }
    if (drag.k === 'box') { drag.x = p.x; drag.y = p.y; return; }
    if (drag.k === 'new' || drag.k === 'close') { const q = drag.q, a = e.shiftKey ? snap45(q, p) : p; if (D(q, a.x, a.y) * Canvas.getZoom() < 3) return; if (drag.k === 'new') { q.ox = a.x; q.oy = a.y; } q.ix = 2 * q.x - a.x; q.iy = 2 * q.y - a.y; }
    else if (drag.k === 'handle') { const q = drag.q, o = drag.h === 'o' ? 'i' : 'o', l = Math.hypot(q[o + 'x'] - q.x, q[o + 'y'] - q.y); q[drag.h + 'x'] = p.x; q[drag.h + 'y'] = p.y; if (!drag.free && !e.altKey && l > 0) { const n = D(q, p.x, p.y) || 1; q[o + 'x'] = q.x - (p.x - q.x) / n * l; q[o + 'y'] = q.y - (p.y - q.y) / n * l; } }
    else if (drag.k === 'points') { const dx = p.x - drag.last.x, dy = p.y - drag.last.y; drag.last = p; sel.forEach(q => { q.x += dx; q.y += dy; q.ix += dx; q.iy += dy; q.ox += dx; q.oy += dy; }); }
    changed();
  }
  function up() {
    const d = drag; drag = null; if (!d) return;
    if (d.k === 'free') { if (d.pts.length > 2) { const a = d.pts[0], b = d.pts.at(-1), cl = Math.hypot(a.x - b.x, a.y - b.y) * Canvas.getZoom() < 12; target(true).push(fit(d.pts, cl, 2 / Canvas.getZoom())); changed('Pluma de forma libre'); } return; }
    if (d.k === 'box') { const x0 = Math.min(d.x0, d.x), x1 = Math.max(d.x0, d.x), y0 = Math.min(d.y0, d.y), y1 = Math.max(d.y0, d.y); target()?.forEach(s => s.pts.forEach(q => { if (q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1) sel.add(q); })); return; }
    if (d.k === 'close') { cur = null; changed('Cerrar trazado'); } else if (d.k === 'new') changed(d.label || 'Pluma'); else if (d.moved) changed('Editar trazado');
  }
  function removePoint(s, q) { s.pts.splice(s.pts.indexOf(q), 1); const t = target(); if (s.pts.length < 2 && t) t.splice(t.indexOf(s), 1); sel.delete(q); if (cur === s) cur = s.pts.length ? s : null; }
  function deleteSelected() { const t = target(); if (!t || !sel.size) return false; [...t].forEach(s => [...s.pts].forEach(q => { if (sel.has(q)) removePoint(s, q); })); changed('Eliminar puntos'); return true; }
  function finish() { if (!cur) return false; if (cur.pts.length < 2) { const t = target(); t?.splice(t.indexOf(cur), 1); } cur = null; sel.clear(); return true; }
  function hover(p) { rubber = cur ? p : null; }
  const TOOLS = ['pen', 'freepen', 'convert', 'direct', 'pathselect'];

  function draw(c, z) {
    const t = Tools.getTool(), a = get(activeId), edit = TOOLS.includes(t), subs = a ? a.subs : edit ? target() : null, lw = 1 / z;
    c.save();
    if (drag?.k === 'free') { c.beginPath(); drag.pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.strokeStyle = '#5aa9ff'; c.lineWidth = 1.5 * lw; c.stroke(); }
    if (drag?.k === 'box') { c.strokeStyle = '#5aa9ff'; c.lineWidth = lw; c.setLineDash([3 * lw, 3 * lw]); c.strokeRect(drag.x0, drag.y0, drag.x - drag.x0, drag.y - drag.y0); c.setLineDash([]); }
    if (subs) {
      c.beginPath(); trace(c, subs); c.lineWidth = 3 * lw; c.strokeStyle = 'rgba(255,255,255,.7)'; c.stroke(); c.lineWidth = 1.2 * lw; c.strokeStyle = '#1f7be0'; c.stroke();
      if (cur && rubber && !drag && t === 'pen') { const l = cur.pts.at(-1); if (l) { c.beginPath(); c.moveTo(l.x, l.y); c.bezierCurveTo(l.ox, l.oy, rubber.x, rubber.y, rubber.x, rubber.y); c.stroke(); } }
      if (edit) subs.forEach(s => s.pts.forEach(q => {
        const on = sel.has(q), r = 3.2 * lw;
        if (on) [['ix', 'iy'], ['ox', 'oy']].forEach(([X, Y]) => { if (q[X] === q.x && q[Y] === q.y) return; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q[X], q[Y]); c.strokeStyle = '#1f7be0'; c.lineWidth = lw; c.stroke(); c.beginPath(); c.arc(q[X], q[Y], r, 0, 7); c.fillStyle = '#1f7be0'; c.fill(); });
        c.fillStyle = on ? '#1f7be0' : '#fff'; c.strokeStyle = '#1f7be0'; c.lineWidth = lw; c.fillRect(q.x - r, q.y - r, r * 2, r * 2); c.strokeRect(q.x - r, q.y - r, r * 2, r * 2);
      }));
    }
    c.restore();
  }
  return {
    trace, flatten, pointAt, bounds, mapSub, mapAll, shape, line, fit, fromSelection, create, activate, remove, deselect, target, current, isShape, changed,
    getState, setState, reset, toSelection, fillPath, strokePath, toShape, down, move, up, hover, finish, deleteSelected, draw, TOOLS, getList: () => list, getActiveId: () => activeId, rename: (id, n) => { const p = get(id); if (p && n) p.name = n; UI.renderPaths?.(); },
  };
})();
