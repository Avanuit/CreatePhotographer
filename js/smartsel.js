// ─── Selecciones inteligentes ──────────────────────────────────────────────
// Selección rápida, selección de objetos, lazo magnético y Seleccionar y
// aplicar máscara. Sin modelos de IA: color, bordes y filtro guiado.

const SmartSel = (() => {
  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const image = () => (Tools.opts.sampleAll || !Layers.getActive().canvas || Layers.getActive().kind === 'group' || Layers.getActive().adj) ? Canvas.flattenedImageData() : (l => (l.display || l.canvas).getContext('2d').getImageData(0, 0, l.canvas.width, l.canvas.height))(Layers.getActive());
  function lumOf(d) { const L = new Float32Array(d.length / 4); for (let i = 0; i < L.length; i++) L[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) * d[i * 4 + 3] / 255; return L; }
  function edges(L, w, h) { const g = new Float32Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; g[i] = Math.hypot(L[i + 1] - L[i - 1] + (L[i - w + 1] - L[i - w - 1] + L[i + w + 1] - L[i + w - 1]) / 2, L[i + w] - L[i - w] + (L[i + w - 1] - L[i - w - 1] + L[i + w + 1] - L[i - w + 1]) / 2) / 2; } return g; }
  function toCanvas(a, w, h) { const c = nc(w, h), x = c.getContext('2d'), im = x.createImageData(w, h); for (let i = 0; i < a.length; i++) im.data[i * 4 + 3] = a[i]; x.putImageData(im, 0, 0); return c; }

  // ── Filtros de caja y guiado (para pegar la máscara a los bordes) ─────────
  function box(a, w, h, r) {
    const t = new Float32Array(a.length), o = new Float32Array(a.length);
    for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = -r; x < w; x++) { if (x + r < w) { s += a[y * w + x + r]; n++; } if (x - r - 1 >= 0) { s -= a[y * w + x - r - 1]; n--; } if (x >= 0) t[y * w + x] = s / n; } }
    for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * w + x]; n--; } if (y >= 0) o[y * w + x] = s / n; } }
    return o;
  }
  function guided(I, p, w, h, r, eps) {
    const mul = (a, b) => a.map((v, i) => v * b[i]), mI = box(I, w, h, r), mp = box(p, w, h, r), cI = box(mul(I, I), w, h, r), cp = box(mul(I, p), w, h, r), a = new Float32Array(I.length), b = new Float32Array(I.length);
    for (let i = 0; i < a.length; i++) { a[i] = (cp[i] - mI[i] * mp[i]) / (cI[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i]; }
    const A = box(a, w, h, r), Bm = box(b, w, h, r); return I.map((v, i) => A[i] * v + Bm[i]);
  }

  // ── Selección rápida ──────────────────────────────────────────────────────
  let q = null;
  function quickStart(x, y, mode) {
    const { width: w, height: h } = Layers.getSize(), im = image();
    q = { w, h, d: im.data, g: edges(lumOf(im.data), w, h), on: new Uint8Array(w * h), mode: mode === 'new' && Selection.has() ? 'add' : mode, pal: [] };
    quickDab(x, y);
  }
  function quickDab(cx, cy) {
    const { w, h, d, g, on, pal } = q, r = Math.max(2, Tools.opts.size / 2), R = r * 2.6 + 6, tol = 14 + Tools.opts.tolerance * 0.8;
    const x0 = Math.max(0, Math.floor(cx - R)), y0 = Math.max(0, Math.floor(cy - R)), x1 = Math.min(w - 1, Math.ceil(cx + R)), y1 = Math.min(h - 1, Math.ceil(cy + R));
    const near = i => { for (const c of pal) if (Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2], (d[i + 3] - c[3]) / 2) < tol) return true; return false; };
    const st = []; let k = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const e = Math.hypot(x - cx, y - cy); if (e > r) continue; const i = y * w + x;
      if (e < r * 0.55) { if (k++ % 7 === 0 && pal.length < 60 && !near(i * 4)) pal.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2], d[i * 4 + 3]]); if (!on[i]) { on[i] = 1; } st.push(i); }
    }
    while (st.length) {
      const i = st.pop(), x = i % w, y = (i / w) | 0;
      for (const [X, Y] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (X < x0 || Y < y0 || X > x1 || Y > y1) continue; const j = Y * w + X; if (on[j] || Math.hypot(X - cx, Y - cy) > R || g[j] > 70 || !near(j * 4)) continue; on[j] = 1; st.push(j); }
    }
    q.dirty = true;
  }
  function quickPreview() { if (!q) return null; if (q.dirty) { const a = new Uint8ClampedArray(q.on.length); for (let i = 0; i < a.length; i++) a[i] = q.on[i] * 110; q.canvas = toCanvas(a, q.w, q.h); const c = q.canvas.getContext('2d'); c.globalCompositeOperation = 'source-in'; c.fillStyle = q.mode === 'subtract' ? '#ff5a5a' : '#5aa9ff'; c.fillRect(0, 0, q.w, q.h); q.dirty = false; } return q.canvas; }
  function quickEnd() {
    if (!q) return; const { w, h, on, mode } = q; q = null;
    // cierra huecos pequeños y suaviza
    const m = box(Float32Array.from(on), w, h, 2), a = new Uint8ClampedArray(w * h); for (let i = 0; i < a.length; i++) a[i] = clamp((m[i] - 0.35) / 0.3, 0, 1) * 255;
    const c = toCanvas(a, w, h); Selection.combine(s => s.drawImage(c, 0, 0), mode, 0);
  }

  // ── Selección de objetos: modelo de color fondo/objeto dentro del rectángulo
  function object(rx, ry, rw, rh, mode) {
    const { width: W, height: H } = Layers.getSize(), im = image();
    const k = Math.min(1, 320 / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
    const f = nc(W, H); f.getContext('2d').putImageData(im, 0, 0); const s = nc(w, h), sc = s.getContext('2d'); sc.imageSmoothingQuality = 'high'; sc.drawImage(f, 0, 0, w, h); const d = sc.getImageData(0, 0, w, h).data;
    const x0 = clamp(Math.floor(rx * k), 0, w - 1), y0 = clamp(Math.floor(ry * k), 0, h - 1), x1 = clamp(Math.ceil((rx + rw) * k), 1, w), y1 = clamp(Math.ceil((ry + rh) * k), 1, h), N = 12, n3 = N * N * N;
    const bin = new Uint16Array(w * h); for (let i = 0; i < bin.length; i++) { const a = d[i * 4 + 3] / 255; bin[i] = Math.min(N - 1, d[i * 4] * a * N / 256 | 0) * N * N + Math.min(N - 1, d[i * 4 + 1] * a * N / 256 | 0) * N + Math.min(N - 1, d[i * 4 + 2] * a * N / 256 | 0); }
    const inR = (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1; let p = new Float32Array(w * h);
    const bw = Math.max(2, Math.round(Math.min(x1 - x0, y1 - y0) * 0.04));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const cx = (x - (x0 + x1) / 2) / ((x1 - x0) / 2), cy = (y - (y0 + y1) / 2) / ((y1 - y0) / 2); p[y * w + x] = clamp(1.15 - Math.hypot(cx, cy) * 0.75, 0.1, 1); if (x - x0 < bw || y - y0 < bw || x1 - x <= bw || y1 - y <= bw) p[y * w + x] = 0.05; }
    const L = lumOf(d).map(v => v / 255), blurHist = a => { const o = new Float32Array(n3); for (let r = 0; r < N; r++) for (let g = 0; g < N; g++) for (let b = 0; b < N; b++) { const i = (r * N + g) * N + b, v = a[i]; if (!v) continue; for (let t = 0; t < 27; t++) { const R = r + t % 3 - 1, G = g + (t / 3 | 0) % 3 - 1, B = b + (t / 9 | 0) - 1; if (R < 0 || G < 0 || B < 0 || R >= N || G >= N || B >= N) continue; o[(R * N + G) * N + B] += v / (1 + Math.abs(R - r) * 2 + Math.abs(G - g) * 2 + Math.abs(B - b) * 2); } } return o; };
    for (let it = 0; it < 6; it++) {
      let F = new Float32Array(n3), G = new Float32Array(n3);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, v = p[i]; F[bin[i]] += v; G[bin[i]] += inR(x, y) ? 1 - v : 0.6; }
      F = blurHist(F); G = blurHist(G); const sf = F.reduce((a, b) => a + b, 0) || 1, sg = G.reduce((a, b) => a + b, 0) || 1, np = new Float32Array(w * h);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * w + x, a = (F[bin[i]] / sf + 1e-9) ** 2.5, b = (G[bin[i]] / sg + 1e-9) ** 2.5; np[i] = a / (a + b); }
      p = guided(L, np, w, h, 4, 0.002).map((v, i) => inR(i % w, (i / w) | 0) ? clamp(v, 0, 1) : 0);
    }
    // componente principal y relleno de agujeros
    const bin2 = p.map(v => v > 0.5 ? 1 : 0), lab = new Int32Array(w * h), size = [0]; let n = 0;
    const flood = (start, val, id) => { const st = [start]; lab[start] = id; let c = 0; while (st.length) { const i = st.pop(); c++; const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < lab.length && !lab[j] && bin2[j] === val) { lab[j] = id; st.push(j); } } return c; };
    for (let i = 0; i < lab.length; i++) if (!lab[i]) { n++; size[n] = flood(i, bin2[i], n); }
    const val = []; for (let i = 0; i < lab.length; i++) val[lab[i]] = bin2[i]; const best = Math.max(0, ...size.filter((_, i) => val[i])); if (!best) return UI.toast('No se distingue ningún objeto en esa zona');
    const border = new Set(); for (let x = 0; x < w; x++) { border.add(lab[x]); border.add(lab[(h - 1) * w + x]); } for (let y = 0; y < h; y++) { border.add(lab[y * w]); border.add(lab[y * w + w - 1]); }
    for (let i = 0; i < p.length; i++) { const l = lab[i]; if (val[l] ? size[l] < best * 0.08 : !border.has(l) && size[l] < best * 0.1) p[i] = val[l] ? 0 : 1; }
    // subir a resolución completa y pegar a los bordes
    const a = new Uint8ClampedArray(p.length); p.forEach((v, i) => { a[i] = v * 255; }); const big = nc(W, H), bc = big.getContext('2d'); bc.imageSmoothingQuality = 'high'; bc.drawImage(toCanvas(a, w, h), 0, 0, W, H);
    const bd = bc.getImageData(0, 0, W, H).data, P = new Float32Array(W * H); for (let i = 0; i < P.length; i++) P[i] = bd[i * 4 + 3] / 255;
    const out = guided(lumOf(im.data).map(v => v / 255), P, W, H, Math.max(2, Math.round(1.5 / k)), 0.0008), oa = new Uint8ClampedArray(W * H); out.forEach((v, i) => { oa[i] = clamp((v - 0.35) / 0.3, 0, 1) * 255; });
    const c = toCanvas(oa, W, H); Selection.combine(s2 => s2.drawImage(c, 0, 0), mode, 0);
  }
  function subject() { const { width: w, height: h } = Layers.getSize(); Heal.busy('Buscando el sujeto…', () => object(w * 0.04, h * 0.04, w * 0.92, h * 0.94, 'new')); }

  // ── Lazo magnético (camino de coste mínimo sobre los bordes) ──────────────
  let mg = null;
  function magnetStart() { const { width: w, height: h } = Layers.getSize(); mg = { w, h, g: edges(lumOf(Canvas.flattenedImageData().data), w, h) }; }
  function magnetPath(a, b) {
    if (!mg) magnetStart(); const { w, h, g } = mg, pad = 18, ax = clamp(Math.round(a.x), 0, w - 1), ay = clamp(Math.round(a.y), 0, h - 1); let bx = clamp(Math.round(b.x), 0, w - 1), by = clamp(Math.round(b.y), 0, h - 1);
    const r = 8; let m = -1, tx = bx, ty = by; for (let y = Math.max(0, by - r); y <= Math.min(h - 1, by + r); y++) for (let x = Math.max(0, bx - r); x <= Math.min(w - 1, bx + r); x++) { const v = g[y * w + x] - Math.hypot(x - bx, y - by) * 2; if (v > m) { m = v; tx = x; ty = y; } } if (m > 12) { bx = tx; by = ty; }
    const x0 = Math.max(0, Math.min(ax, bx) - pad), y0 = Math.max(0, Math.min(ay, by) - pad), W = Math.min(w - 1, Math.max(ax, bx) + pad) - x0 + 1, H = Math.min(h - 1, Math.max(ay, by) + pad) - y0 + 1;
    if (W * H > 90000) return [{ x: ax, y: ay }, { x: bx, y: by }];
    const D = new Float32Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H), heap = [], push = (k, d) => { heap.push([d, k]); let i = heap.length - 1; while (i) { const q2 = (i - 1) >> 1; if (heap[q2][0] <= heap[i][0]) break; [heap[q2], heap[i]] = [heap[i], heap[q2]]; i = q2; } };
    const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return t; };
    const S = (ay - y0) * W + ax - x0, E = (by - y0) * W + bx - x0; D[S] = 0; push(S, 0);
    while (heap.length) { const [d0, k] = pop(); if (done[k]) continue; done[k] = 1; if (k === E) break; const x = k % W, y = (k / W) | 0; for (let t = 0; t < 8; t++) { const dx = [1, -1, 0, 0, 1, 1, -1, -1][t], dy = [0, 0, 1, -1, 1, -1, 1, -1][t], X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (done[j]) continue; const c = d0 + (0.04 + 1 / (1 + g[(Y + y0) * w + X + x0] * 0.12)) * (t > 3 ? 1.414 : 1); if (c < D[j]) { D[j] = c; prev[j] = k; push(j, c); } } }
    const out = []; for (let k = E; k >= 0; k = prev[k]) out.push({ x: k % W + x0 + 0.5, y: ((k / W) | 0) + y0 + 0.5 }); return out.reverse();
  }
  function magnetEnd() { mg = null; }

  // ── Seleccionar y aplicar máscara ─────────────────────────────────────────
  function refine() {
    if (!Selection.has()) return UI.toast('Haz primero una selección');
    const { width: w, height: h } = Layers.getSize(), im = Canvas.flattenedImageData(), I = lumOf(im.data).map(v => v / 255), md = Selection.getMask().getContext('2d').getImageData(0, 0, w, h).data, base = new Float32Array(w * h);
    for (let i = 0; i < base.length; i++) base[i] = md[i * 4 + 3] / 255;
    let res = null, view = 'overlay', raf = 0; const flat = Canvas.flattenedCanvas(); let cur = null;
    const compute = v => {
      let p = base; const r = +v.radius; if (r > 0) p = guided(I, p, w, h, r, 0.0006).map(x => clamp(x, 0, 1));
      if (+v.smooth) { p = box(box(p, w, h, +v.smooth), w, h, +v.smooth).map(x => clamp((x - 0.5) * (1 + +v.smooth) + 0.5, 0, 1)); }
      if (+v.feather) p = box(box(p, w, h, Math.ceil(v.feather / 2)), w, h, Math.ceil(v.feather / 2));
      const c = 1 / Math.max(0.02, 1 - v.contrast / 100), sh = v.shift / 200; const a = new Uint8ClampedArray(p.length);
      for (let i = 0; i < a.length; i++) a[i] = clamp((p[i] + sh * (p[i] > 0.004 ? 1 : 0) - 0.5) * c + 0.5, 0, 1) * 255; return toCanvas(a, w, h);
    };
    const paint = ctx => {
      if (!res) return; ctx.save(); ctx.globalCompositeOperation = 'copy';
      if (view === 'mask') { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); const t = nc(w, h), c = t.getContext('2d'); c.drawImage(res, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(t, 0, 0); ctx.restore(); return; }
      const cutc = nc(w, h), c = cutc.getContext('2d'); c.drawImage(flat, 0, 0); c.globalCompositeOperation = 'destination-in'; c.drawImage(res, 0, 0);
      if (view === 'overlay') { ctx.drawImage(flat, 0, 0); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = 'rgba(255,40,40,.5)'; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(cutc, 0, 0); }
      else { ctx.clearRect(0, 0, w, h); ctx.globalCompositeOperation = 'source-over'; if (view !== 'trans') { ctx.fillStyle = view === 'white' ? '#fff' : '#000'; ctx.fillRect(0, 0, w, h); } ctx.drawImage(cutc, 0, 0); }
      ctx.restore();
    };
    const run = v => { cur = v; view = v.view; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { res = compute(cur); Canvas.setViewFilter(paint); }); };
    const F = [['radius', 'Detección de bordes · radio', 0, 40, 4], ['smooth', 'Suavizar', 0, 10, 0], ['feather', 'Calar', 0, 60, 0], ['contrast', 'Contraste', 0, 100, 10], ['shift', 'Desplazar borde', -100, 100, 0]].map(([id, label, min, max, value]) => ({ id, label, type: 'range', min, max, value }));
    const dlg = UI.dialog({ title: 'Seleccionar y aplicar máscara', side: true, fields: [{ id: 'view', label: 'Vista', type: 'select', options: [['overlay', 'Superponer rojo'], ['black', 'Sobre negro'], ['white', 'Sobre blanco'], ['mask', 'Blanco y negro'], ['trans', 'Sobre capas']], value: 'overlay' }, ...F, { id: 'out', label: 'Salida a', type: 'select', options: [['sel', 'Selección'], ['mask', 'Máscara de capa'], ['layer', 'Nueva capa'], ['layermask', 'Nueva capa con máscara']], value: 'sel' }],
      onInput: run, onCancel: () => { cancelAnimationFrame(raf); Canvas.setViewFilter(null); },
      ok: v => {
        cancelAnimationFrame(raf); res = compute(v); Canvas.setViewFilter(null); Selection.combine(s => s.drawImage(res, 0, 0), 'new', 0); if (v.out === 'sel') return;
        if (v.out === 'layer') Layers.layerVia(false); else { if (v.out === 'layermask') { const s = Selection.snapshot(); Selection.clear(); Layers.duplicateLayer(); Selection.restore(s); } Layers.addMask('selection'); Selection.clear(); }
        Canvas.composite(); Layers.commit('Seleccionar y aplicar máscara');
      } });
    if (dlg) run({ view: 'overlay', radius: 4, smooth: 0, feather: 0, contrast: 10, shift: 0 });
  }
  return { quickStart, quickDab, quickPreview, quickEnd, object, subject, magnetStart, magnetPath, magnetEnd, refine };
})();
