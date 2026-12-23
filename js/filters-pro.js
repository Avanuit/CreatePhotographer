// ─── Más filtros ───────────────────────────────────────────────────────────
// Amplía el catálogo de Adjust: galería de desenfoques, ruido, pixelización,
// distorsión, artísticos, interpretación, Camera Raw y corrección de lente.

(() => {
  const { clamp, L, hex, rgb2hsl, hsl2rgb, withCtx, convolve, blurCanvas, distort, rankFilter, R, C, S, K } = Adjust.kit, { PX, CF, CATALOG, INSTANT } = Adjust;
  const read = c => c.getContext('2d').getImageData(0, 0, c.width, c.height);
  const write = (src, id) => withCtx(src, c => c.putImageData(id, 0, 0));
  // recorre los píxeles con la función f(d, i, x, y)
  const each = (src, f) => { const id = read(src), w = src.width; for (let i = 0, p = 0; i < id.data.length; i += 4, p++) f(id.data, i, p % w, (p / w) | 0); return write(src, id); };
  const rand = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const hash = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s) * 43758.5453; return v - Math.floor(v); };
  function noise(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (hash(xi, yi, s) * (1 - u) + hash(xi + 1, yi, s) * u) * (1 - v) + (hash(xi, yi + 1, s) * (1 - u) + hash(xi + 1, yi + 1, s) * u) * v; }
  const fbm = (x, y, s, n = 5) => { let f = 0, a = 0.5, k = 1; for (let i = 0; i < n; i++) { f += noise(x * k, y * k, s) * a; a *= 0.5; k *= 2; } return f; };
  const mix = (a, b, t) => a + (b - a) * t, smooth = t => (t = clamp(t, 0, 1), t * t * (3 - 2 * t));

  // ── Desenfoques ───────────────────────────────────────────────────────────
  // disco de radio r con suma por filas (bokeh); realza las luces si boost > 0
  function disc(src, r, boost = 0) {
    r = Math.max(1, Math.round(r)); const w = src.width, h = src.height, s = read(src).data, out = new ImageData(w, h), d = out.data, W1 = w + 1, P = [0, 1, 2, 3].map(() => new Float64Array(W1 * h));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, k = y * W1 + x, l = L(s[i], s[i + 1], s[i + 2]), g = s[i + 3] / 255 * (1 + boost * Math.max(0, l - 190) / 12); for (let c = 0; c < 3; c++) P[c][k + 1] = P[c][k] + s[i + c] * g; P[3][k + 1] = P[3][k] + g; }
    const A = new Float64Array(W1 * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) A[y * W1 + x + 1] = A[y * W1 + x] + s[(y * w + x) * 4 + 3];
    const hw = []; for (let y = -r; y <= r; y++) hw.push(Math.round(Math.sqrt(r * r - y * y)));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let q = [0, 0, 0, 0], a = 0, n = 0;
      for (let k = -r; k <= r; k++) { const Y = y + k; if (Y < 0 || Y >= h) continue; const x0 = Math.max(0, x - hw[k + r]) + Y * W1, x1 = Math.min(w, x + hw[k + r] + 1) + Y * W1; for (let c = 0; c < 4; c++) q[c] += P[c][x1] - P[c][x0]; a += A[x1] - A[x0]; n += x1 - x0; }
      const o = (y * w + x) * 4; if (q[3] > 0) { d[o] = q[0] / q[3]; d[o + 1] = q[1] / q[3]; d[o + 2] = q[2] / q[3]; } d[o + 3] = a / n;
    }
    return write(src, out);
  }
  // desenfoque variable: mezcla niveles según m(x, y) ∈ [0, 1]
  function varBlur(src, r, m) {
    const lv = [src, r > 3 ? blurCanvas(src, r * 0.12) : src, blurCanvas(src, r * 0.35), blurCanvas(src, r * 0.7)].map(c => read(c).data), P = [0, 0.2, 0.55, 1], w = src.width, h = src.height, out = new ImageData(w, h), d = out.data;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const t = m(x / w, y / h, x, y); let k = 0; while (k < 2 && t > P[k + 1]) k++; const f = clamp((t - P[k]) / (P[k + 1] - P[k]), 0, 1); for (let c = 0; c < 4; c++) d[i + c] = mix(lv[k][i + c], lv[k + 1][i + c], f); }
    return write(src, out);
  }
  function bilateral(src, r, T) {
    const w = src.width, h = src.height, s = read(src).data, out = new ImageData(w, h), d = out.data, st = Math.max(1, Math.round(r / 5)), k = 1 / (T * 2.5);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, S3 = [0, 0, 0], N = [0, 0, 0];
      for (let j = -r; j <= r; j += st) { const Y = clamp(y + j, 0, h - 1) * w; for (let i = -r; i <= r; i += st) { const q = (Y + clamp(x + i, 0, w - 1)) * 4; for (let c = 0; c < 3; c++) { const v = 1 - Math.abs(s[q + c] - s[o + c]) * k; if (v > 0) { S3[c] += s[q + c] * v; N[c] += v; } } } }
      for (let c = 0; c < 3; c++) d[o + c] = N[c] ? S3[c] / N[c] : s[o + c]; d[o + 3] = s[o + 3];
    }
    return write(src, out);
  }
  CF.surfaceBlur = (src, p) => bilateral(src, p.radius, p.threshold);
  CF.lensBlur = (src, p) => disc(src, p.radius, p.boost / 20);
  CF.tiltShift = (src, p) => { const a = p.angle * Math.PI / 180, w = src.width, h = src.height, cy = p.pos / 100; return varBlur(src, p.radius, (u, v) => { const t = Math.abs((v - cy) * Math.cos(a) + (u - 0.5) * w / h * Math.sin(a)) - p.focus / 200; return smooth(t / (p.fall / 100 + 0.001)); }); };
  CF.irisBlur = (src, p) => { const w = src.width, h = src.height, k = Math.min(w, h); return varBlur(src, p.radius, (u, v, x, y) => smooth((Math.hypot((x - w * p.x / 100) / (p.round / 50), y - h * p.y / 100) / k - p.size / 200) / (p.fall / 100 + 0.001))); };
  CF.fieldBlur = (src, p) => varBlur(src, p.radius, (u, v) => { const a = p.angle * Math.PI / 180, t = 0.5 + (u - 0.5) * Math.cos(a) - (v - 0.5) * Math.sin(a); return mix(p.a / 100, p.b / 100, clamp(t, 0, 1)); });
  CF.average = src => { const d = read(src).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; r += d[i] * a; g += d[i + 1] * a; b += d[i + 2] * a; n += a; } return withCtx(src, c => { c.fillStyle = n ? `rgb(${r / n | 0},${g / n | 0},${b / n | 0})` : '#0000'; c.fillRect(0, 0, src.width, src.height); }); };

  // ── Ruido ─────────────────────────────────────────────────────────────────
  CF.dust = (src, p) => { const m = read(rankFilter(src, p.radius, 'median')).data; return each(src, (d, i) => { if (Math.max(Math.abs(d[i] - m[i]), Math.abs(d[i + 1] - m[i + 1]), Math.abs(d[i + 2] - m[i + 2])) >= p.threshold) { d[i] = m[i]; d[i + 1] = m[i + 1]; d[i + 2] = m[i + 2]; } }); };
  CF.reduceNoise = (src, p) => {
    const b = read(bilateral(src, 3, 4 + p.strength * 0.5)).data, c = read(blurCanvas(src, 1 + p.color / 12)).data, o = read(src).data;
    return each(src, (d, i) => { const l0 = L(b[i], b[i + 1], b[i + 2]), l1 = L(c[i], c[i + 1], c[i + 2]), lo = L(o[i], o[i + 1], o[i + 2]), k = p.color / 100, l = mix(l0, lo, p.detail / 100 * 0.6); for (let q = 0; q < 3; q++) d[i + q] = l + mix(b[i + q] - l0, c[i + q] - l1, k); });
  };
  CF.despeckle = src => rankFilter(src, 1, 'median');
  PX.filmGrain = (d, p) => { const r = rand(11); for (let i = 0; i < d.length; i += 4) { const l = L(d[i], d[i + 1], d[i + 2]) / 255, n = (r() + r() - 1) * p.grain * 1.6 * (1 - Math.abs(l - 0.45) * 0.8), h = l > 1 - p.area / 40 ? p.light : 0; d[i] += n + h; d[i + 1] += n + h; d[i + 2] += n + h; } };

  // ── Pixelizar ─────────────────────────────────────────────────────────────
  function cells(src, size, fn) {
    const w = src.width, h = src.height, gw = Math.ceil(w / size) + 2, gh = Math.ceil(h / size) + 2, r = rand(5), px = new Float32Array(gw * gh), py = new Float32Array(gw * gh), sum = new Float32Array(gw * gh * 5), s = read(src).data, own = new Int32Array(w * h), edge = new Float32Array(w * h);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { px[j * gw + i] = (i - 1 + r()) * size; py[j * gw + i] = (j - 1 + r()) * size; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const gx = (x / size | 0) + 1, gy = (y / size | 0) + 1; let b = 1e9, b2 = 1e9, k = 0;
      for (let j = gy - 1; j <= gy + 1; j++) for (let i = gx - 1; i <= gx + 1; i++) { if (i < 0 || j < 0 || i >= gw || j >= gh) continue; const q = j * gw + i, e = Math.hypot(px[q] - x, py[q] - y); if (e < b) { b2 = b; b = e; k = q; } else if (e < b2) b2 = e; }
      const o = y * w + x, a = s[o * 4 + 3]; own[o] = k; edge[o] = b2 - b; for (let c = 0; c < 3; c++) sum[k * 5 + c] += s[o * 4 + c] * a; sum[k * 5 + 3] += a; sum[k * 5 + 4]++;
    }
    const col = k => { const a = sum[k * 5 + 3] || 1; return [sum[k * 5] / a, sum[k * 5 + 1] / a, sum[k * 5 + 2] / a]; };
    return fn({ own, edge, col, px, py, n: gw * gh, sum });
  }
  CF.crystallize = (src, p) => cells(src, p.cell, g => each(src, (d, i) => { const c = g.col(g.own[i / 4]); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; }));
  CF.stainedGlass = (src, p) => cells(src, p.cell, g => { const b = hex(ColorWheel.getFgColor().startsWith('#') ? ColorWheel.getFgColor() : '#101010'); return each(src, (d, i, x, y) => { const k = i / 4, c = g.col(g.own[k]), q = g.edge[k] < p.border, l = 1 + p.light / 20 * (1 - Math.hypot(x / src.width - 0.5, y / src.height - 0.5) * 1.6); d[i] = q ? b.r : c[0] * l; d[i + 1] = q ? b.g : c[1] * l; d[i + 2] = q ? b.b : c[2] * l; }); });
  CF.pointillize = (src, p) => cells(src, p.cell, g => withCtx(src, c => { c.fillStyle = ColorWheel.getBgColor(); c.fillRect(0, 0, src.width, src.height); for (let k = 0; k < g.n; k++) { if (!g.sum[k * 5 + 4]) continue; const q = g.col(k); c.fillStyle = `rgb(${q.map(Math.round)})`; c.beginPath(); c.arc(g.px[k], g.py[k], p.cell * 0.56, 0, 7); c.fill(); } }));
  CF.colorHalftone = (src, p) => {
    const w = src.width, h = src.height, s = read(src).data, r = p.radius, layer = (ch, ang, col) => withCtx(src, c => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = col; const a = ang * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), n = Math.ceil(Math.hypot(w, h) / r / 2) + 1, st = r * 1.5; c.beginPath();
      for (let j = -n * 1.4 | 0; j <= n * 1.4; j++) for (let i = -n * 1.4 | 0; i <= n * 1.4; i++) { const x = w / 2 + (i * cs - j * sn) * st, y = h / 2 + (i * sn + j * cs) * st; if (x < -r || y < -r || x > w + r || y > h + r) continue; const o = (clamp(y | 0, 0, h - 1) * w + clamp(x | 0, 0, w - 1)) * 4, v = ch < 0 ? 1 - L(s[o], s[o + 1], s[o + 2]) / 255 : 1 - s[o + ch] / 255, q = Math.sqrt(v) * r * 0.95; if (q > 0.3) { c.moveTo(x + q, y); c.arc(x, y, q, 0, 7); } } c.fill();
    });
    if (p.mode === 'bw') return layer(-1, 45, '#000'); return withCtx(src, c => { c.drawImage(layer(0, 108, '#0ff'), 0, 0); c.globalCompositeOperation = 'multiply'; c.drawImage(layer(1, 162, '#f0f'), 0, 0); c.drawImage(layer(2, 90, '#ff0'), 0, 0); });
  };
  CF.fragment = src => withCtx(src, c => { [[-4, -4], [4, -4], [-4, 4], [4, 4]].forEach(([x, y], i) => { c.globalAlpha = 1 / (i + 1); c.drawImage(src, x, y); }); });
  CF.facet = src => CF.oilPaint(src, { radius: 2, gloss: 0 });

  // ── Distorsionar ──────────────────────────────────────────────────────────
  CF.wave = (src, p) => { const T = Math.PI * 2, f = t => p.type === 'sine' ? Math.sin(t * T) : p.type === 'triangle' ? 1 - 4 * Math.abs(((t % 1) + 1.25) % 1 - 0.5) : ((t % 1 + 1) % 1) < 0.5 ? 1 : -1; return distort(src, (x, y) => [x + f(y / p.length) * p.amp * p.h / 100, y + f(x / p.length) * p.amp * p.v / 100]); };
  CF.zigzag = (src, p) => distort(src, (x, y, w, h) => { const cx = w / 2, cy = h / 2, dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy), R0 = Math.min(w, h) / 2; if (r >= R0 || !r) return [x, y]; const a = Math.sin(r / R0 * p.ridges * Math.PI) * p.amount / 100 * (1 - r / R0); if (p.mode === 'around') { const t = a * 1.2, c = Math.cos(t), s = Math.sin(t); return [cx + dx * c - dy * s, cy + dx * s + dy * c]; } const k = 1 + a * 0.35; return p.mode === 'out' ? [cx + dx * k, cy + dy * k] : [x + a * R0 * 0.15, y + a * R0 * 0.15]; });
  CF.shear = (src, p) => distort(src, (x, y, w, h) => { const t = y / h, o = (p.top * (1 - t) ** 2 + p.mid * 2 * t * (1 - t) + p.bottom * t * t) * w / 100; return [p.wrap ? (((x - o) % w) + w) % w : x - o, y]; });
  CF.displace = (src, p) => { const l = Layers.byId(+p.layer), m = l && l.canvas.width === src.width ? read(l.display || l.canvas).data : null; if (!m) return src; return distort(src, (x, y, w) => { const i = (y * w + x) * 4, v = (L(m[i], m[i + 1], m[i + 2]) / 127.5 - 1) * m[i + 3] / 255; return [x + v * p.h, y + v * p.v]; }); };
  CF.glass = (src, p) => distort(src, (x, y) => [x + (fbm(x / p.scale, y / p.scale, 3, 3) - 0.44) * p.amount * 3, y + (fbm(x / p.scale + 40, y / p.scale + 9, 3, 3) - 0.44) * p.amount * 3]);

  // ── Estilizar y artísticos ────────────────────────────────────────────────
  CF.diffuse = (src, p) => { const r = rand(3); return distort(src, (x, y) => [x + (r() - 0.5) * 2 * p.amount, y + (r() - 0.5) * 2 * p.amount]); };
  CF.wind = (src, p) => { const id = read(src), s = new Uint8ClampedArray(id.data), d = id.data, w = src.width, h = src.height, r = rand(9), dir = p.dir === 'right' ? -1 : 1; for (let y = 0; y < h; y++) for (let k = 0; k < w; k++) { const x = dir > 0 ? w - 1 - k : k, i = (y * w + x) * 4, n = x + dir; if (n < 0 || n >= w) continue; const j = (y * w + n) * 4, g = L(d[j], d[j + 1], d[j + 2]) - L(s[i], s[i + 1], s[i + 2]); if (g > 12 && r() < p.amount / 100) { const f = 0.75 + r() * 0.22; for (let c = 0; c < 3; c++) d[i + c] = mix(s[i + c], d[j + c], f); } } return write(src, id); };
  const sobel = src => { const s = read(src).data, w = src.width, h = src.height, o = new Float32Array(w * h), v = (x, y) => { const i = (clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)) * 4; return L(s[i], s[i + 1], s[i + 2]); }; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = Math.hypot(v(x + 1, y - 1) + 2 * v(x + 1, y) + v(x + 1, y + 1) - v(x - 1, y - 1) - 2 * v(x - 1, y) - v(x - 1, y + 1), v(x - 1, y + 1) + 2 * v(x, y + 1) + v(x + 1, y + 1) - v(x - 1, y - 1) - 2 * v(x, y - 1) - v(x + 1, y - 1)); return o; };
  CF.glowingEdges = (src, p) => { const b = p.smooth > 1 ? blurCanvas(src, p.smooth / 3) : src, e = convolve(b, [-1, -1, -1, -1, 8, -1, -1, -1, -1]), k = p.bright / 4, f = each(e, (d, i) => { d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }); return p.width > 1 ? rankFilter(f, p.width - 1, 'max') : f; };
  CF.traceContour = (src, p) => { const s = read(src).data, w = src.width; return each(src, (d, i, x, y) => { for (let c = 0; c < 3; c++) { const a = s[i + c] >= p.level, r = x < w - 1 ? s[i + 4 + c] >= p.level : a, b = i + w * 4 < s.length ? s[i + w * 4 + c] >= p.level : a; d[i + c] = a !== r || a !== b ? 0 : 255; } }); };
  CF.tiles = (src, p) => withCtx(src, c => { const s = src.height / p.n, r = rand(21); c.fillStyle = ColorWheel.getBgColor(); c.fillRect(0, 0, src.width, src.height); for (let y = 0; y < src.height; y += s) for (let x = 0; x < src.width; x += s) c.drawImage(src, x, y, s, s, x + (r() - 0.5) * s * p.offset / 50, y + (r() - 0.5) * s * p.offset / 50, s, s); });
  // Kuwahara: pintura al óleo
  CF.oilPaint = (src, p) => {
    const w = src.width, h = src.height, s = read(src).data, r = Math.round(p.radius), W1 = w + 1, I = [0, 1, 2, 3, 4].map(() => new Float64Array(W1 * (h + 1)));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, l = L(s[i], s[i + 1], s[i + 2]), k = (y + 1) * W1 + x + 1, q = [s[i], s[i + 1], s[i + 2], l, l * l]; for (let c = 0; c < 5; c++) I[c][k] = q[c] + I[c][k - 1] + I[c][k - W1] - I[c][k - W1 - 1]; }
    const o = each(src, (d, i, x, y) => {
      let best = Infinity, B = null;
      for (let q = 0; q < 4; q++) { const x0 = clamp(q & 1 ? x : x - r, 0, w - 1), x1 = clamp(q & 1 ? x + r : x, 0, w - 1) + 1, y0 = clamp(q & 2 ? y : y - r, 0, h - 1), y1 = clamp(q & 2 ? y + r : y, 0, h - 1) + 1, n = (x1 - x0) * (y1 - y0), g = c => (I[c][y1 * W1 + x1] - I[c][y0 * W1 + x1] - I[c][y1 * W1 + x0] + I[c][y0 * W1 + x0]) / n, m = g(3), v = g(4) - m * m; if (v < best) { best = v; B = [g(0), g(1), g(2)]; } }
      d[i] = B[0]; d[i + 1] = B[1]; d[i + 2] = B[2];
    });
    if (!p.gloss) return o; const e = convolve(o, [-2, -1, 0, -1, 1, 1, 0, 1, 2]), ed = read(e).data, k = p.gloss / 100; return each(o, (d, i) => { const v = (L(ed[i], ed[i + 1], ed[i + 2]) - L(d[i], d[i + 1], d[i + 2])) * k * 0.6; d[i] += v; d[i + 1] += v; d[i + 2] += v; });
  };
  CF.posterEdges = (src, p) => { const e = sobel(blurCanvas(src, 1)), n = Math.max(2, p.levels) - 1; return each(src, (d, i) => { const k = 1 - clamp((e[i / 4] - 60 + p.thick * 5) / 200 * p.intensity / 5, 0, 1); for (let c = 0; c < 3; c++) d[i + c] = Math.round(d[i + c] / 255 * n) / n * 255 * k; }); };
  CF.cutout = (src, p) => { const m = rankFilter(blurCanvas(src, p.simple / 2 + 0.1), Math.max(1, p.simple), 'median'), n = p.levels - 1; return each(m, (d, i) => { const l = L(d[i], d[i + 1], d[i + 2]) || 1, k = Math.round(l / 255 * n) / n * 255 / l; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }); };
  CF.sketch = (src, p) => {
    const g = each(src, (d, i) => { d[i] = d[i + 1] = d[i + 2] = L(d[i], d[i + 1], d[i + 2]); }), inv = each(g, (d, i) => { d[i] = d[i + 1] = d[i + 2] = 255 - d[i]; }), b = read(blurCanvas(inv, p.detail)).data, o = read(src).data;
    return each(g, (d, i) => { let v = clamp(d[i] * 255 / Math.max(1, 255 - b[i])); v = 255 * Math.pow(v / 255, 1 + p.dark / 20); if (p.color) { const l = L(o[i], o[i + 1], o[i + 2]) || 1; for (let c = 0; c < 3; c++) d[i + c] = v * mix(1, o[i + c] / l, 0.8); } else d[i] = d[i + 1] = d[i + 2] = v; });
  };
  CF.watercolor = (src, p) => { const m = CF.oilPaint(src, { radius: p.radius, gloss: 0 }), e = sobel(m); return each(m, (d, i, x, y) => { const t = (fbm(x / 40, y / 40, 8, 4) - 0.47) * p.texture * 1.3, k = 1 - clamp(e[i / 4] / 900 * p.edge / 10, 0, 0.6); for (let c = 0; c < 3; c++) d[i + c] = clamp(d[i + c] * k * 0.92 + 24 + t); }); };
  CF.neon = (src, p) => { const e = sobel(blurCanvas(src, 1)), c = hex(p.color), g = each(src, (d, i) => { const v = clamp(e[i / 4] / 200 * p.bright / 10, 0, 1.4); d[i] = c.r * v; d[i + 1] = c.g * v; d[i + 2] = c.b * v; }); return withCtx(src, x => { x.drawImage(g, 0, 0); x.globalCompositeOperation = 'lighter'; x.drawImage(blurCanvas(g, p.size), 0, 0); x.drawImage(blurCanvas(g, p.size * 2.5), 0, 0); }); };
  CF.texturizer = (src, p) => { const s = p.scale / 100, f = { canvas: (x, y) => (Math.sin(x * 1.6) + Math.sin(y * 1.6)) / 4 + 0.5 + (hash(x | 0, y | 0, 2) - 0.5) * 0.25, brick: (x, y) => { const r = Math.floor(y / 14), u = (x + (r % 2) * 14) % 28; return u < 2 || y % 14 < 2 ? 0 : 0.8 + noise(x / 2, y / 2, 4) * 0.2; }, burlap: (x, y) => (Math.sin(x * 0.9) * 0.5 + 0.5) * ((x / 7 + y / 7 | 0) % 2 ? 1 : 0.6) * (Math.sin(y * 0.9) * 0.3 + 0.7), sand: (x, y) => noise(x / 1.4, y / 1.4, 6) }[p.type]; return each(src, (d, i, x, y) => { const v = (f(x / s, y / s) - f((x + 1) / s, (y + 1) / s)) * p.relief * 7; d[i] += v; d[i + 1] += v; d[i + 2] += v; }); };

  // ── Interpretar ───────────────────────────────────────────────────────────
  CF.diffClouds = (src, p) => { const s = p.seed * 13.7, k = 0.012 * p.scale / 100; return each(src, (d, i, x, y) => { const f = clamp((fbm(x * k, y * k, s, 6) - 0.2) * 1.6, 0, 1) * 255; d[i] = Math.abs(d[i] - f); d[i + 1] = Math.abs(d[i + 1] - f); d[i + 2] = Math.abs(d[i + 2] - f); }); };
  CF.fibers = (src, p) => { const a = Utils.parseColor(ColorWheel.getFgColor()), b = Utils.parseColor(ColorWheel.getBgColor()), s = p.seed * 7.3; return withCtx(src, c => { const im = c.createImageData(src.width, src.height), d = im.data; for (let y = 0, i = 0; y < src.height; y++) for (let x = 0; x < src.width; x++, i += 4) { const wob = noise(x / 60, y / 90, s) * p.variance, v = clamp((noise((x + wob) / 1.6, y / (p.strength * 6), s) * 0.6 + noise((x + wob) / 5, y / (p.strength * 12), s + 4) * 0.5 - 0.15) * 1.3, 0, 1); d[i] = mix(a.r, b.r, v); d[i + 1] = mix(a.g, b.g, v); d[i + 2] = mix(a.b, b.b, v); d[i + 3] = 255; } c.putImageData(im, 0, 0); }); };
  CF.lensFlare = (src, p) => withCtx(src, c => {
    const w = src.width, h = src.height, x = w * p.x / 100, y = h * p.y / 100, D = Math.hypot(w, h), k = p.bright / 100; c.drawImage(src, 0, 0); c.globalCompositeOperation = 'screen';
    const g = (X, Y, r, stops) => { const q = c.createRadialGradient(X, Y, 0, X, Y, r); stops.forEach(([o, col]) => q.addColorStop(o, col)); c.fillStyle = q; c.fillRect(X - r, Y - r, r * 2, r * 2); };
    g(x, y, D * 0.32 * k, [[0, 'rgba(255,250,235,1)'], [0.08, 'rgba(255,225,170,.8)'], [0.35, 'rgba(255,140,70,.25)'], [1, 'rgba(0,0,0,0)']]); g(x, y, D * 0.16 * k, [[0, 'rgba(0,0,0,0)'], [0.86, 'rgba(0,0,0,0)'], [0.93, 'rgba(255,120,80,.35)'], [1, 'rgba(0,0,0,0)']]);
    for (let i = 0; i < 14; i++) { c.save(); c.translate(x, y); c.rotate(i * Math.PI / 7 + 0.2); const len = D * (0.1 + (i % 3) * 0.06) * k, q = c.createLinearGradient(0, 0, len, 0); q.addColorStop(0, 'rgba(255,235,200,.5)'); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.beginPath(); c.moveTo(0, -2 * k); c.lineTo(len, 0); c.lineTo(0, 2 * k); c.fill(); c.restore(); }
    [[0.4, 0.03, '120,200,255'], [0.7, 0.018, '255,190,90'], [1.15, 0.05, '90,255,170'], [1.45, 0.025, '255,110,140'], [1.8, 0.085, '110,140,255']].forEach(([t, r, col]) => g(mix(x, w / 2, t), mix(y, h / 2, t), D * r * k, [[0, `rgba(${col},.18)`], [0.85, `rgba(${col},.28)`], [1, 'rgba(0,0,0,0)']]));
  });
  CF.lighting = (src, p) => { const w = src.width, h = src.height, c = hex(p.color), lx = w * p.x / 100, ly = h * p.y / 100, r = Math.hypot(w, h) * p.size / 100, s = read(src).data, a = p.angle * Math.PI / 180; return each(src, (d, i, x, y) => { let f; if (p.type === 'dir') f = p.power / 50; else { const dx = x - lx, dy = y - ly, q = Math.hypot(dx, dy) / r; f = Math.max(0, 1 - q * q) * p.power / 40; if (p.type === 'spot') { const e = Math.abs(((Math.atan2(-dy, dx) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI); f *= smooth(1.4 - e / 0.45) + 0.1 * (q < 0.05 ? 1 : 0); } } let b = 0; if (p.relief && x > 0 && y > 0) { const j = i - 4 - w * 4; b = (L(s[i], s[i + 1], s[i + 2]) - L(s[j], s[j + 1], s[j + 2])) / 255 * p.relief / 12; } const k = p.ambient / 100; d[i] *= k + f * (1 + b) * c.r / 255; d[i + 1] *= k + f * (1 + b) * c.g / 255; d[i + 2] *= k + f * (1 + b) * c.b / 255; }); };

  // ── Otros ─────────────────────────────────────────────────────────────────
  CF.custom = (src, p) => { let k = String(p.kernel).trim().split(/[\s,;]+/).map(Number).filter(v => !isNaN(v)), n = Math.floor(Math.sqrt(k.length)); if (n % 2 === 0) n--; if (n < 1) return src; k = k.slice(0, n * n); return convolve(src, k, p.scale || 1, p.offset); };
  CF.lensCorrection = (src, p) => {
    const w = src.width, h = src.height, k = p.dist / 250, a = p.rot * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), z = 100 / p.zoom, map = f => (x, y) => { let u = (x - w / 2) / (w / 2), v = (y - h / 2) / (h / 2); u *= z; v *= z; const q = 1 + p.persV / 250 * v + p.persH / 250 * u; u /= q; v /= q; const X = u * w / h, r2 = (X * X + v * v) / (1 + (w / h) ** 2), m = (1 + k * r2 * 2) * f; u *= m; v *= m; const Y = v * h, U = u * w; return [w / 2 + (U * cs - Y * sn) / 2, h / 2 + (U * sn + Y * cs) / 2]; };
    let o = distort(src, map(1)); const ca = p.chroma / 4000;
    if (ca) { const r = read(distort(src, map(1 + ca))).data, b = read(distort(src, map(1 - ca))).data; o = each(o, (d, i) => { d[i] = r[i]; d[i + 2] = b[i + 2]; }); }
    const m = map(1); o = each(o, (d, i, x, y) => { const [X, Y] = m(x, y); if (X < -1 || Y < -1 || X > w || Y > h) d[i + 3] = 0; }); return p.vig ? CF.vignette(o, { amount: p.vig, midpoint: 50 }) : o;
  };
  CF.cameraRaw = (src, p) => {
    const w = src.width, h = src.height, rad = Math.max(6, Math.min(w, h) / 40), big = p.clarity || p.dehaze || p.shadows || p.highlights ? read(blurCanvas(src, rad)).data : null, fine = p.texture || p.sharpen ? read(blurCanvas(src, 1.2)).data : null; let s0 = src;
    if (p.noise) s0 = CF.reduceNoise(src, { strength: p.noise / 2, color: p.noise, detail: 10 });
    const ex = Math.pow(2, p.exposure), ct = p.contrast / 100, wb = [1 + p.temp / 300 + p.tint / 900, 1 - p.tint / 400, 1 - p.temp / 300 + p.tint / 900], ho = [p.hR, p.hY, p.hG, p.hC, p.hB, p.hM], anyH = ho.some(v => v), r = rand(17), dz = p.dehaze / 100;
    let o = each(s0, (d, i) => {
      let q = [d[i], d[i + 1], d[i + 2]].map((v, n) => Math.pow(v / 255, 2.2) * ex * wb[n]).map(v => Math.pow(Math.max(0, v), 1 / 2.2)); let l = L(...q);
      const lb = big ? Math.pow(Math.pow(L(big[i], big[i + 1], big[i + 2]) / 255, 2.2) * ex, 1 / 2.2) : l; let t = l;
      if (p.shadows) t += p.shadows / 100 * 0.55 * (1 - smooth(lb * 1.9)) * (p.shadows > 0 ? (1 - t) * 0.7 : t); if (p.highlights) t += p.highlights / 100 * 0.5 * smooth(lb * 1.8 - 0.8) * (p.highlights > 0 ? 1 - t : t);
      if (p.whites) t += p.whites / 100 * 0.25 * t * t; if (p.blacks) t += p.blacks / 100 * 0.2 * (1 - t) ** 3;
      if (p.clarity) t += (l - lb) * p.clarity / 100 * 0.9 * (1 - Math.abs(l - 0.5)); if (fine) { const lf = L(fine[i], fine[i + 1], fine[i + 2]) / 255, e = L(d[i], d[i + 1], d[i + 2]) / 255 - lf; t += e * (p.texture / 70 + p.sharpen / 45); }
      if (dz) t = dz > 0 ? (t - lb * 0.35 * dz) / (1 - 0.35 * dz * 0.9) : mix(t, 0.75, -dz * 0.45);
      if (ct) { const c = clamp(t, 0, 1); t = ct > 0 ? mix(t, c * c * (3 - 2 * c), ct) : mix(t, 0.5 + (t - 0.5) * 0.5, -ct); }
      const k = l > 0.001 ? t / l : 1, add = l > 0.001 ? 0 : t; q = q.map(v => v * k + add);
      const mx = Math.max(...q), mn = Math.min(...q), st = mx - mn, sv = 1 + p.saturation / 100 + p.vibrance / 100 * (1 - clamp(st * 1.6, 0, 1)) + (dz > 0 ? dz * 0.25 : 0), lum = L(...q); q = q.map(v => lum + (v - lum) * sv);
      if (anyH) { const [hh, ss, ll] = rgb2hsl(...q.map(v => clamp(v, 0, 1) * 255)), f = hh * 6, a = Math.floor(f) % 6, b = f - Math.floor(f), kS = 1 + mix(ho[a], ho[(a + 1) % 6], b) / 100; q = hsl2rgb(hh, clamp(ss * kS, 0, 1), ll).map(v => v / 255); }
      const gr = p.grain ? (r() + r() - 1) * p.grain * 0.5 : 0; d[i] = q[0] * 255 + gr; d[i + 1] = q[1] * 255 + gr; d[i + 2] = q[2] * 255 + gr;
    });
    return p.vig ? CF.vignette(o, { amount: p.vig, midpoint: 50 }) : o;
  };
  CF.hdr = (src, p) => { const b = read(blurCanvas(src, p.radius)).data; return each(src, (d, i) => { const l = L(d[i], d[i + 1], d[i + 2]) / 255, lb = L(b[i], b[i + 1], b[i + 2]) / 255, base = mix(lb, Math.pow(lb, 0.55), p.compress / 100), t = clamp(base + (l - lb) * (1 + p.detail / 40), 0, 1), k = l > 0.004 ? t / l : 1, v = L(d[i], d[i + 1], d[i + 2]) * k, s = 1 + p.sat / 100; for (let c = 0; c < 3; c++) d[i + c] = v + (d[i + c] * k - v) * s; }); };
  CF.matchColor = (src, p) => {
    const l = p.layer === 'all' ? null : Layers.byId(+p.layer), ref = l ? l.display || l.canvas : Canvas.flattenedCanvas();
    const stat = c => { const d = read(c).data, m = [0, 0, 0], v = [0, 0, 0]; let n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 20) continue; n++; for (let k = 0; k < 3; k++) { m[k] += d[i + k]; v[k] += d[i + k] ** 2; } } n = n || 1; return [m.map(x => x / n), v.map((x, k) => Math.sqrt(Math.max(1, x / n - (m[k] / n) ** 2)))]; };
    const [ma, sa] = stat(src), [mb, sb] = stat(ref), f = 1 - p.fade / 100; return each(src, (d, i) => { const q = [0, 1, 2].map(k => ((d[i + k] - ma[k]) * sb[k] / sa[k] + mb[k])), lm = L(...q); for (let k = 0; k < 3; k++) d[i + k] = mix(d[i + k], (lm + (q[k] - lm) * p.intensity / 100) * p.lum / 100, f); });
  };
  PX.replaceColor = (d, p) => { const c = hex(p.color); for (let i = 0; i < d.length; i += 4) { const e = Math.hypot(d[i] - c.r, d[i + 1] - c.g, d[i + 2] - c.b), w = smooth(1.5 - e / (p.fuzz * 1.4 + 1)); if (!w) continue; let [h, s, l] = rgb2hsl(d[i], d[i + 1], d[i + 2]); h = (h + p.hue / 360 + 1) % 1; s = clamp(s * (1 + p.sat / 100), 0, 1); l = p.light > 0 ? l + (1 - l) * p.light / 100 : l * (1 + p.light / 100); const o = hsl2rgb(h, s, l); for (let k = 0; k < 3; k++) d[i + k] = mix(d[i + k], o[k], w); } };

  // ── Consulta de colores (LUT 3D) ──────────────────────────────────────────
  const luts = new Map(), N = 17;
  const bake = f => { const a = new Uint8ClampedArray(N ** 3 * 3); let i = 0; for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) { const o = f(r / (N - 1), g / (N - 1), b / (N - 1)); a[i++] = o[0] * 255; a[i++] = o[1] * 255; a[i++] = o[2] * 255; } return { n: N, a }; };
  const lm = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b, LOOKS = {
    teal: ['Cine · turquesa y naranja', (r, g, b) => { const l = lm(r, g, b), s = smooth(l); return [mix(r, r * 1.08 + 0.02, s) - (1 - s) * 0.05, g * 0.98 + 0.01, b + (1 - s) * 0.09 - s * 0.08]; }],
    night: ['Noche americana', (r, g, b) => { const l = lm(r, g, b); return [mix(r, l, 0.6) * 0.45, mix(g, l, 0.5) * 0.55, mix(b, l, 0.3) * 0.8 + 0.04]; }],
    fade: ['Película desvaída', (r, g, b) => [0.09 + r * 0.84, 0.08 + g * 0.82, 0.12 + b * 0.74]],
    bleach: ['Retención de plata', (r, g, b) => { const l = lm(r, g, b), o = v => { const m = mix(v, l, 0.55); return l < 0.5 ? 2 * m * l : 1 - 2 * (1 - m) * (1 - l); }; return [o(r), o(g), o(b)].map((v, i) => mix([r, g, b][i], v, 0.8)); }],
    warm: ['Hora dorada', (r, g, b) => [Math.pow(r, 0.85), Math.pow(g, 0.96) * 0.97, Math.pow(b, 1.25) * 0.88]], cold: ['Amanecer frío', (r, g, b) => [Math.pow(r, 1.15) * 0.92, g * 0.99, Math.pow(b, 0.82)]],
    cross: ['Proceso cruzado', (r, g, b) => [smooth(r) * 0.95 + 0.03, smooth(g * 0.98 + 0.02), 0.18 + b * 0.62]], noir: ['Noir', (r, g, b) => { const v = smooth(r * 0.5 + g * 0.4 + b * 0.1); return [v, v, v * 0.98 + 0.01]; }],
  };
  function cube(text) {
    let n = 0; const v = []; text.split(/\r?\n/).forEach(l => { l = l.trim(); if (/^LUT_3D_SIZE/i.test(l)) n = +l.split(/\s+/)[1]; else if (/^[-\d.]/.test(l)) v.push(...l.split(/\s+/).map(Number)); });
    if (!n || n > 65 || v.length < n ** 3 * 3) throw new Error('cube'); const a = new Uint8ClampedArray(n ** 3 * 3); for (let i = 0; i < a.length; i++) a[i] = v[i] * 255; let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return n + ':' + btoa(s);
  }
  function lutOf(p) { const key = p.look === 'file' ? p.file : p.look; if (!key) return null; if (!luts.has(key)) luts.set(key, p.look === 'file' ? (([n, b]) => ({ n: +n, a: Uint8ClampedArray.from(atob(b), c => c.charCodeAt(0)) }))(key.split(':')) : bake(LOOKS[key][1])); return luts.get(key); }
  PX.colorLookup = (d, p) => {
    const t = lutOf(p); if (!t) return; const { n, a } = t, k = (n - 1) / 255, f = p.amount / 100;
    for (let i = 0; i < d.length; i += 4) { const r = d[i] * k, g = d[i + 1] * k, b = d[i + 2] * k, r0 = Math.min(n - 2, r | 0), g0 = Math.min(n - 2, g | 0), b0 = Math.min(n - 2, b | 0), x = r - r0, y = g - g0, z = b - b0; for (let c = 0; c < 3; c++) { const q = (R1, G1, B1) => a[(((b0 + B1) * n + g0 + G1) * n + r0 + R1) * 3 + c], v = mix(mix(mix(q(0, 0, 0), q(1, 0, 0), x), mix(q(0, 1, 0), q(1, 1, 0), x), y), mix(mix(q(0, 0, 1), q(1, 0, 1), x), mix(q(0, 1, 1), q(1, 1, 1), x), y), z); d[i + c] += (v - d[i + c]) * f; } }
  };

  const layerOptions = all => () => [...(all ? [['all', 'Todo lo visible']] : []), ...Layers.getAll().filter(l => l.kind !== 'group' && !l.adj && l !== Layers.getActive()).map(l => [String(l.id), l.name.replace(/[<&"]/g, '')])];
  const P = (id, label, min, max, v, u = '%', st = 1) => R(id, label, min, max, v, st, u);
  Object.assign(CATALOG, {
    colorLookup: { title: 'Consulta de colores', px: 'colorLookup', params: [S('look', 'Aspecto', [...Object.entries(LOOKS).map(([k, v]) => [k, v[0]]), ['file', 'Archivo .cube']], 'teal'), { id: 'file', label: 'Archivo LUT', type: 'file', accept: '.cube', read: cube, value: '' }, P('amount', 'Intensidad', 0, 100, 100)] },
    replaceColor: { title: 'Reemplazar color', px: 'replaceColor', params: [K('color', 'Color a reemplazar', '#ff0000'), R('fuzz', 'Tolerancia', 1, 200, 60), R('hue', 'Tono', -180, 180, 60), R('sat', 'Saturación', -100, 100, 0), R('light', 'Luminosidad', -100, 100, 0)] },
    matchColor: { title: 'Igualar color', cf: 'matchColor', note: 'Adapta los colores de esta capa a los de otra.', params: [{ id: 'layer', label: 'Origen', type: 'select', options: layerOptions(true), value: 'all' }, P('lum', 'Luminancia', 1, 200, 100), P('intensity', 'Intensidad de color', 0, 200, 100), P('fade', 'Transición', 0, 100, 0)] },
    hdr: { title: 'Tonos HDR', cf: 'hdr', params: [R('radius', 'Radio', 1, 150, 40, 1, 'px'), P('compress', 'Comprimir iluminaciones', 0, 100, 50), P('detail', 'Detalle', -40, 200, 40), P('sat', 'Saturación', -100, 100, 15)] },
    cameraRaw: { title: 'Filtro de Camera Raw', cf: 'cameraRaw', params: [R('temp', 'Temperatura', -100, 100, 0), R('tint', 'Matiz', -100, 100, 0), R('exposure', 'Exposición', -5, 5, 0, 0.05), R('contrast', 'Contraste', -100, 100, 0), R('highlights', 'Iluminaciones', -100, 100, 0), R('shadows', 'Sombras', -100, 100, 0), R('whites', 'Blancos', -100, 100, 0), R('blacks', 'Negros', -100, 100, 0), R('texture', 'Textura', -100, 100, 0), R('clarity', 'Claridad', -100, 100, 0), R('dehaze', 'Borrar neblina', -100, 100, 0), R('vibrance', 'Intensidad', -100, 100, 0), R('saturation', 'Saturación', -100, 100, 0), R('hR', 'Saturación · rojos', -100, 100, 0), R('hY', 'Saturación · amarillos', -100, 100, 0), R('hG', 'Saturación · verdes', -100, 100, 0), R('hC', 'Saturación · cianes', -100, 100, 0), R('hB', 'Saturación · azules', -100, 100, 0), R('hM', 'Saturación · magentas', -100, 100, 0), R('sharpen', 'Enfoque', 0, 150, 0), R('noise', 'Reducción de ruido', 0, 100, 0), R('grain', 'Grano', 0, 100, 0), R('vig', 'Viñeta', -100, 100, 0)] },
    lensCorrection: { title: 'Corrección de lente', cf: 'lensCorrection', free: true, params: [R('dist', 'Distorsión', -100, 100, 0), R('chroma', 'Aberración cromática', -100, 100, 0), R('vig', 'Viñeta', -100, 100, 0), R('persV', 'Perspectiva vertical', -100, 100, 0), R('persH', 'Perspectiva horizontal', -100, 100, 0), R('rot', 'Ángulo', -45, 45, 0, 0.1, '°'), P('zoom', 'Escala', 50, 200, 100)] },
    surfaceBlur: { title: 'Desenfoque de superficie', cf: 'surfaceBlur', params: [R('radius', 'Radio', 1, 40, 8, 1, 'px'), R('threshold', 'Umbral', 2, 120, 20)] },
    lensBlur: { title: 'Desenfoque de lente', cf: 'lensBlur', free: true, params: [R('radius', 'Radio', 1, 60, 10, 1, 'px'), R('boost', 'Brillo de las luces', 0, 100, 30)] },
    tiltShift: { title: 'Desplazamiento de inclinación', cf: 'tiltShift', params: [R('radius', 'Desenfoque', 1, 100, 20, 1, 'px'), P('pos', 'Centro', 0, 100, 50), P('focus', 'Zona nítida', 0, 100, 20), P('fall', 'Transición', 1, 100, 25), R('angle', 'Ángulo', -90, 90, 0, 1, '°')] },
    irisBlur: { title: 'Desenfoque de iris', cf: 'irisBlur', params: [R('radius', 'Desenfoque', 1, 100, 20, 1, 'px'), P('x', 'Centro X', 0, 100, 50), P('y', 'Centro Y', 0, 100, 50), P('size', 'Zona nítida', 0, 100, 40), R('round', 'Anchura', 10, 150, 60), P('fall', 'Transición', 1, 100, 30)] },
    fieldBlur: { title: 'Desenfoque de campo', cf: 'fieldBlur', params: [R('radius', 'Desenfoque', 1, 100, 25, 1, 'px'), P('a', 'Inicio', 0, 100, 0), P('b', 'Final', 0, 100, 100), R('angle', 'Ángulo', -180, 180, 90, 1, '°')] },
    dust: { title: 'Polvo y rascaduras', cf: 'dust', params: [R('radius', 'Radio', 1, 25, 2, 1, 'px'), R('threshold', 'Umbral', 0, 255, 20)] },
    reduceNoise: { title: 'Reducir ruido', cf: 'reduceNoise', params: [P('strength', 'Intensidad', 0, 100, 40), P('color', 'Ruido de color', 0, 100, 45), P('detail', 'Conservar detalles', 0, 100, 30)] },
    filmGrain: { title: 'Grano de película', px: 'filmGrain', params: [R('grain', 'Grano', 0, 60, 14), R('area', 'Área de iluminación', 0, 20, 0), R('light', 'Intensidad de las luces', 0, 60, 10)] },
    crystallize: { title: 'Cristalizar', cf: 'crystallize', params: [R('cell', 'Tamaño de celda', 3, 200, 14, 1, 'px')] },
    pointillize: { title: 'Puntillista', cf: 'pointillize', params: [R('cell', 'Tamaño de celda', 3, 100, 8, 1, 'px')] },
    colorHalftone: { title: 'Semitono de color', cf: 'colorHalftone', params: [R('radius', 'Radio máximo', 3, 60, 6, 1, 'px'), S('mode', 'Tintas', [['cmy', 'Cian, magenta y amarillo'], ['bw', 'Negro']], 'cmy')] },
    wave: { title: 'Onda', cf: 'wave', free: true, params: [S('type', 'Tipo', [['sine', 'Sinusoidal'], ['triangle', 'Triangular'], ['square', 'Cuadrada']], 'sine'), R('length', 'Longitud de onda', 4, 600, 120, 1, 'px'), R('amp', 'Amplitud', 1, 200, 18, 1, 'px'), P('h', 'Horizontal', 0, 100, 100), P('v', 'Vertical', 0, 100, 60)] },
    zigzag: { title: 'Zigzag', cf: 'zigzag', free: true, params: [R('amount', 'Cantidad', -100, 100, 40), R('ridges', 'Crestas', 1, 20, 6), S('mode', 'Estilo', [['pond', 'Ondas de estanque'], ['out', 'Desde el centro'], ['around', 'Alrededor del centro']], 'pond')] },
    shear: { title: 'Proyectar', cf: 'shear', free: true, params: [P('top', 'Arriba', -100, 100, 0), P('mid', 'Centro', -100, 100, 25), P('bottom', 'Abajo', -100, 100, 0), C('wrap', 'Dar la vuelta', true)] },
    displace: { title: 'Desplazar', cf: 'displace', free: true, note: 'Desplaza los píxeles según la luminosidad de otra capa.', params: [{ id: 'layer', label: 'Mapa', type: 'select', options: layerOptions(false), value: '' }, R('h', 'Escala horizontal', -100, 100, 10), R('v', 'Escala vertical', -100, 100, 10)] },
    glass: { title: 'Cristal', cf: 'glass', free: true, params: [R('amount', 'Distorsión', 1, 60, 12), R('scale', 'Escala', 2, 80, 10)] },
    diffuse: { title: 'Difuminar', cf: 'diffuse', params: [R('amount', 'Cantidad', 1, 30, 3, 1, 'px')] },
    wind: { title: 'Viento', cf: 'wind', params: [P('amount', 'Intensidad', 10, 99, 85), S('dir', 'Dirección', [['left', 'Hacia la izquierda'], ['right', 'Hacia la derecha']], 'left')] },
    glowingEdges: { title: 'Bordes resplandecientes', cf: 'glowingEdges', params: [R('width', 'Anchura', 1, 10, 2), R('bright', 'Brillo', 1, 20, 8), R('smooth', 'Suavidad', 1, 15, 4)] },
    traceContour: { title: 'Trazar contorno', cf: 'traceContour', params: [R('level', 'Nivel', 1, 254, 128)] },
    tiles: { title: 'Azulejos', cf: 'tiles', params: [R('n', 'Número de azulejos', 2, 60, 10), P('offset', 'Desplazamiento', 0, 99, 12)] },
    oilPaint: { title: 'Pintura al óleo', cf: 'oilPaint', params: [R('radius', 'Pincelada', 1, 20, 4, 1, 'px'), P('gloss', 'Brillo', 0, 100, 30)] },
    posterEdges: { title: 'Bordes añadidos', cf: 'posterEdges', params: [R('thick', 'Grosor', 0, 10, 3), R('intensity', 'Intensidad', 1, 15, 6), R('levels', 'Niveles', 2, 12, 5)] },
    cutout: { title: 'Cuarteado de colores planos', cf: 'cutout', params: [R('levels', 'Niveles', 2, 8, 5), R('simple', 'Simplicidad', 1, 12, 4)] },
    sketch: { title: 'Lápiz', cf: 'sketch', params: [R('detail', 'Trazo', 1, 60, 10, 1, 'px'), R('dark', 'Oscuridad', 0, 60, 15), C('color', 'Lápices de color', false)] },
    watercolor: { title: 'Acuarela', cf: 'watercolor', params: [R('radius', 'Pincelada', 1, 16, 5, 1, 'px'), R('edge', 'Bordes', 0, 60, 20), R('texture', 'Papel', 0, 100, 40)] },
    neon: { title: 'Resplandor de neón', cf: 'neon', params: [K('color', 'Color', '#38e1ff'), R('bright', 'Brillo', 1, 40, 14), R('size', 'Tamaño', 1, 40, 6, 1, 'px')] },
    stainedGlass: { title: 'Vidriera', cf: 'stainedGlass', note: 'El emplomado usa el color frontal.', params: [R('cell', 'Tamaño de celda', 5, 200, 26, 1, 'px'), R('border', 'Grosor del borde', 0, 20, 3, 1, 'px'), R('light', 'Intensidad de la luz', 0, 10, 2)] },
    texturizer: { title: 'Texturizar', cf: 'texturizer', params: [S('type', 'Textura', [['canvas', 'Lienzo'], ['brick', 'Ladrillo'], ['burlap', 'Arpillera'], ['sand', 'Arenisca']], 'canvas'), P('scale', 'Escala', 50, 400, 100), R('relief', 'Relieve', 1, 50, 10)] },
    diffClouds: { title: 'Nubes de diferencia', cf: 'diffClouds', params: [P('scale', 'Escala', 10, 400, 100), R('seed', 'Variación', 1, 100, 7)] },
    fibers: { title: 'Fibras', cf: 'fibers', free: true, params: [R('variance', 'Variación', 1, 64, 16), R('strength', 'Intensidad', 1, 64, 8), R('seed', 'Semilla', 1, 100, 3)] },
    lensFlare: { title: 'Destello', cf: 'lensFlare', params: [P('x', 'Posición X', 0, 100, 30), P('y', 'Posición Y', 0, 100, 30), P('bright', 'Brillo', 10, 300, 100)] },
    lighting: { title: 'Efectos de iluminación', cf: 'lighting', params: [S('type', 'Luz', [['point', 'Punto'], ['spot', 'Foco'], ['dir', 'Infinita']], 'point'), K('color', 'Color', '#fff2d8'), R('power', 'Intensidad', 1, 150, 55), P('x', 'Posición X', 0, 100, 50), P('y', 'Posición Y', 0, 100, 35), P('size', 'Alcance', 5, 150, 50), R('angle', 'Dirección del foco', -180, 180, -90, 1, '°'), P('ambient', 'Luz ambiente', 0, 100, 20), R('relief', 'Relieve por textura', 0, 100, 0)] },
    custom: { title: 'A medida', cf: 'custom', note: 'Matriz de convolución cuadrada e impar (3 × 3, 5 × 5…).', params: [{ id: 'kernel', label: 'Matriz', type: 'area', value: '0 0 0 0 0\n0 0 -1 0 0\n0 -1 5 -1 0\n0 0 -1 0 0\n0 0 0 0 0' }, R('scale', 'Escala', 1, 100, 1), R('offset', 'Desplazamiento', -255, 255, 0)] },
  });
  CATALOG.vignette.title = 'Viñeta';
  Object.assign(INSTANT, { average: { title: 'Promedio', cf: 'average' }, despeckle: { title: 'Destramar', cf: 'despeckle' }, fragment: { title: 'Fragmento', cf: 'fragment' }, facet: { title: 'Faceta', cf: 'facet' } });
})();
