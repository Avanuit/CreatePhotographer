// ─── Reparación ────────────────────────────────────────────────────────────
// Relleno según contenido (PatchMatch multiescala), fusión sin costuras para
// pincel corrector y parche, y corrección de ojos rojos.

const Heal = (() => {
  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const R = 3;                                   // radio de parche (7 × 7)

  function holeBounds(m, w, h) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (m[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : { x0, y0, x1, y1 };
  }
  function half(L) {
    const w = L.w >> 1, h = L.h >> 1, c = new Float32Array(w * h * 3), hole = new Uint8Array(w * h), bad = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; let r = 0, g = 0, b = 0, n = 0;
      for (let k = 0; k < 4; k++) { const j = (y * 2 + (k >> 1)) * L.w + x * 2 + (k & 1); if (L.hole[j]) hole[i] = 1; else if (L.bad[j]) bad[i] = 1; else { r += L.c[j * 3]; g += L.c[j * 3 + 1]; b += L.c[j * 3 + 2]; n++; } }
      if (n) { c[i * 3] = r / n; c[i * 3 + 1] = g / n; c[i * 3 + 2] = b / n; }
    }
    return { w, h, c, hole, bad };
  }
  // centros de parche válidos (sin agujero) y objetivos (tocan el agujero)
  function prepare(L) {
    const { w, h, hole, bad } = L, I = new Int32Array((w + 1) * (h + 1)), J = new Int32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y + 1) * (w + 1) + x + 1, i = y * w + x; I[k] = I[k - 1] + I[k - w - 1] - I[k - w - 2] + (hole[i] || bad[i] ? 1 : 0); J[k] = J[k - 1] + J[k - w - 1] - J[k - w - 2] + hole[i]; }
    const sum = (S, x, y) => S[(y + R + 1) * (w + 1) + x + R + 1] - S[(y - R) * (w + 1) + x + R + 1] - S[(y + R + 1) * (w + 1) + x - R] + S[(y - R) * (w + 1) + x - R];
    L.ok = new Uint8Array(w * h); const src = [], tgt = [];
    for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) { const i = y * w + x; if (!sum(I, x, y)) { L.ok[i] = 1; src.push(i); } else if (sum(J, x, y)) tgt.push(i); }
    L.src = src; L.tgt = tgt;
  }
  function dist(L, p, q, best) {
    const { c, w } = L; let s = 0;
    for (let y = -R; y <= R; y++) { let a = (p + y * w - R) * 3, b = (q + y * w - R) * 3; for (let x = 0; x < (2 * R + 1) * 3; x++) { const d = c[a++] - c[b++]; s += d * d; } if (s >= best) return s; }
    return s;
  }
  function em(L, nnf, iters) {
    const { w, h, c, hole, ok, src, tgt } = L, D = new Float32Array(w * h).fill(Infinity), max = Math.max(w, h);
    for (let it = 0; it < iters; it++) {
      for (const p of tgt) { const q = nnf[p]; D[p] = q >= 0 && ok[q] ? dist(L, p, q, Infinity) : Infinity; if (D[p] === Infinity) { nnf[p] = src[Math.random() * src.length | 0]; D[p] = dist(L, p, nnf[p], Infinity); } }
      for (let pass = 0; pass < 2; pass++) {
        const back = (it + pass) & 1, st = back ? 1 : -1;
        for (let n = 0; n < tgt.length; n++) {
          const p = tgt[back ? tgt.length - 1 - n : n]; let bq = nnf[p], bd = D[p];
          for (const o of [st, st * w]) { const pn = p + o; if (pn < 0 || pn >= nnf.length) continue; const qn = nnf[pn]; if (qn < 0) continue; const q = qn - o; if (q >= 0 && q < ok.length && ok[q]) { const d = dist(L, p, q, bd); if (d < bd) { bd = d; bq = q; } } }
          for (let r = max; r >= 1; r *= 0.5) {
            const qx = bq % w, qy = (bq / w) | 0, x = Math.round(qx + (Math.random() * 2 - 1) * r), y = Math.round(qy + (Math.random() * 2 - 1) * r);
            if (x < R || y < R || x >= w - R || y >= h - R) continue; const q = y * w + x; if (!ok[q]) continue; const d = dist(L, p, q, bd); if (d < bd) { bd = d; bq = q; }
          }
          nnf[p] = bq; D[p] = bd;
        }
      }
      vote(L, nnf, D, it === iters - 1 ? 0.35 : 1);
    }
    void hole; void c;
  }
  function vote(L, nnf, D, sharp) {
    const { w, c, hole, tgt } = L, acc = new Float32Array(c.length), W = new Float32Array(w * L.h); let m = 0;
    for (const p of tgt) m += D[p]; const s2 = Math.max(20, m / tgt.length) * sharp;
    for (const p of tgt) {
      const k = Math.exp(-D[p] / (2 * s2)) + 1e-6, q = nnf[p];
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const i = p + y * w + x; if (!hole[i]) continue; const j = (q + y * w + x) * 3; acc[i * 3] += c[j] * k; acc[i * 3 + 1] += c[j + 1] * k; acc[i * 3 + 2] += c[j + 2] * k; W[i] += k; }
    }
    for (let i = 0; i < W.length; i++) if (W[i]) { c[i * 3] = acc[i * 3] / W[i]; c[i * 3 + 1] = acc[i * 3 + 1] / W[i]; c[i * 3 + 2] = acc[i * 3 + 2] / W[i]; }
  }
  // relleno inicial: del borde hacia dentro
  function onion(L) {
    const { w, h, c, hole, bad } = L, un = new Uint8Array(w * h); let left = [];
    for (let i = 0; i < un.length; i++) if (hole[i] || bad[i]) { un[i] = 1; left.push(i); }
    while (left.length) {
      const done = [], rest = [];
      for (const i of left) {
        const x = i % w, y = (i / w) | 0; let r = 0, g = 0, b = 0, n = 0;
        for (let k = 0; k < 8; k++) { const X = x + [-1, 1, 0, 0, -1, 1, -1, 1][k], Y = y + [0, 0, -1, 1, -1, -1, 1, 1][k]; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (un[j]) continue; r += c[j * 3]; g += c[j * 3 + 1]; b += c[j * 3 + 2]; n++; }
        if (n) { c[i * 3] = r / n; c[i * 3 + 1] = g / n; c[i * 3 + 2] = b / n; done.push(i); } else rest.push(i);
      }
      if (!done.length) break; done.forEach(i => { un[i] = 0; }); left = rest;
    }
  }
  function inpaint(rgba, w, h, hole) {
    const c = new Float32Array(w * h * 3), bad = new Uint8Array(w * h), L0 = { w, h, c, hole, bad };
    for (let i = 0; i < w * h; i++) { c[i * 3] = rgba[i * 4]; c[i * 3 + 1] = rgba[i * 4 + 1]; c[i * 3 + 2] = rgba[i * 4 + 2]; if (!hole[i] && rgba[i * 4 + 3] < 128) bad[i] = 1; }
    const b = holeBounds(hole, w, h), thick = Math.min(b.x1 - b.x0, b.y1 - b.y0) + 1, pyr = [L0];
    while (thick / 2 ** (pyr.length - 1) > 8 && Math.min(pyr.at(-1).w, pyr.at(-1).h) > 40) pyr.push(half(pyr.at(-1)));
    pyr.forEach(prepare);
    while (pyr.length > 1 && pyr.at(-1).src.length < 30) pyr.pop();
    if (!pyr[0].src.length) { onion(L0); return c; }
    let nnf = null;
    for (let k = pyr.length - 1; k >= 0; k--) {
      const L = pyr[k], f = new Int32Array(L.w * L.h).fill(-1);
      if (!nnf) onion(L);
      else {
        const P = pyr[k + 1];
        for (const p of L.tgt) { const x = p % L.w, y = (p / L.w) | 0, px = Math.min(P.w - 1, x >> 1), py = Math.min(P.h - 1, y >> 1), q = nnf[py * P.w + px]; if (q >= 0) { const qx = (q % P.w) * 2 + (x & 1), qy = ((q / P.w) | 0) * 2 + (y & 1), j = qy * L.w + qx; if (j < L.ok.length && L.ok[j]) f[p] = j; } if (f[p] < 0) f[p] = L.src[Math.random() * L.src.length | 0]; }
        onion(L); vote(L, f, new Float32Array(L.w * L.h), 1);
      }
      em(L, f, k === pyr.length - 1 ? 8 : k === 0 && pyr.length > 2 ? 2 : 4); nnf = f;
    }
    return c;
  }

  // rellena `mask` (alfa) en un canvas con contenido sintetizado del entorno
  function fill(canvas, maskCanvas, source) {
    const { width: W, height: H } = canvas, m = maskCanvas.getContext('2d').getImageData(0, 0, W, H).data, full = new Uint8Array(W * H);
    for (let i = 0; i < full.length; i++) full[i] = m[i * 4 + 3] > 8 ? 1 : 0;
    const b = holeBounds(full, W, H); if (!b) return false;
    const grow = Math.max(48, Math.round(Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.9));
    const x0 = Math.max(0, b.x0 - grow), y0 = Math.max(0, b.y0 - grow), x1 = Math.min(W, b.x1 + grow + 1), y1 = Math.min(H, b.y1 + grow + 1), w = x1 - x0, h = y1 - y0;
    if (w < 9 || h < 9) return false;
    const img = (source || canvas).getContext('2d').getImageData(x0, y0, w, h), d = img.data, hole = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) hole[y * w + x] = full[(y + y0) * W + x + x0];
    if (!hole.includes(0)) return false;
    // agujeros enormes: se sintetiza a menor escala y se amplía
    const k = Math.min(1, 520 / Math.max(b.x1 - b.x0, b.y1 - b.y0)); let col;
    if (k < 1) {
      const sw = Math.round(w * k), sh = Math.round(h * k), t = nc(w, h); t.getContext('2d').putImageData(img, 0, 0); const s = nc(sw, sh), sc = s.getContext('2d', { willReadFrequently: true }); sc.imageSmoothingQuality = 'high'; sc.drawImage(t, 0, 0, sw, sh);
      const sd = sc.getImageData(0, 0, sw, sh), hs = new Uint8Array(sw * sh);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (hole[y * w + x]) hs[Math.min(sh - 1, y * k | 0) * sw + Math.min(sw - 1, x * k | 0)] = 1;
      const r = inpaint(sd.data, sw, sh, hs); for (let i = 0; i < hs.length; i++) { sd.data[i * 4] = r[i * 3]; sd.data[i * 4 + 1] = r[i * 3 + 1]; sd.data[i * 4 + 2] = r[i * 3 + 2]; sd.data[i * 4 + 3] = 255; }
      sc.putImageData(sd, 0, 0); const big = nc(w, h), bc = big.getContext('2d'); bc.imageSmoothingQuality = 'high'; bc.drawImage(s, 0, 0, w, h); const bd = bc.getImageData(0, 0, w, h).data;
      col = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) { col[i * 3] = bd[i * 4]; col[i * 3 + 1] = bd[i * 4 + 1]; col[i * 3 + 2] = bd[i * 4 + 2]; }
    } else col = inpaint(d, w, h, hole);
    const ctx = canvas.getContext('2d'), dst = ctx.getImageData(x0, y0, w, h), o = dst.data;
    for (let i = 0; i < hole.length; i++) if (hole[i]) {
      const a = m[(((i / w) | 0) + y0) * W * 4 + (i % w + x0) * 4 + 3] / 255, oa = o[i * 4 + 3] / 255;
      for (let c = 0; c < 3; c++) o[i * 4 + c] = o[i * 4 + c] * (1 - a) * (oa ? 1 : 0) + col[i * 3 + c] * (oa ? a : 1);
      o[i * 4 + 3] = (a + oa * (1 - a)) * 255;
    }
    ctx.putImageData(dst, x0, y0); return true;
  }

  // ── Fusión sin costuras ───────────────────────────────────────────────────
  // Resuelve la diferencia fuente/destino como una membrana con el borde fijo.
  function seamless(canvas, srcCanvas, maskCanvas, opacity = 1) {
    const { width: W, height: H } = canvas, m = maskCanvas.getContext('2d').getImageData(0, 0, W, H).data, full = new Uint8Array(W * H);
    for (let i = 0; i < full.length; i++) full[i] = m[i * 4 + 3] > 8 ? 1 : 0;
    const b = holeBounds(full, W, H); if (!b) return;
    const x0 = Math.max(0, b.x0 - 2), y0 = Math.max(0, b.y0 - 2), w = Math.min(W, b.x1 + 3) - x0, h = Math.min(H, b.y1 + 3) - y0;
    const ctx = canvas.getContext('2d'), T = ctx.getImageData(x0, y0, w, h), t = T.data, s = srcCanvas.getContext('2d').getImageData(x0, y0, w, h).data;
    const inside = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) inside[y * w + x] = full[(y + y0) * W + x + x0] && s[(y * w + x) * 4 + 3] > 8 ? 1 : 0;
    const f = [0, 1, 2].map(c => {
      const v = new Float32Array(w * h), known = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (inside[i]) continue; const near = (x && inside[i - 1]) || (x < w - 1 && inside[i + 1]) || (y && inside[i - w]) || (y < h - 1 && inside[i + w]); if (near && t[i * 4 + 3] > 8 && s[i * 4 + 3] > 8) { v[i] = t[i * 4 + c] - s[i * 4 + c]; known[i] = 1; } }
      return solve(v, known, inside, w, h);
    });
    for (let i = 0; i < w * h; i++) {
      if (!inside[i]) continue; const a = m[((((i / w) | 0) + y0) * W + i % w + x0) * 4 + 3] / 255 * opacity;
      for (let c = 0; c < 3; c++) t[i * 4 + c] += (Math.min(255, Math.max(0, s[i * 4 + c] + f[c][i])) - t[i * 4 + c]) * a;
      t[i * 4 + 3] = Math.max(t[i * 4 + 3], s[i * 4 + 3] * a);
    }
    ctx.putImageData(T, x0, y0);
  }
  function solve(v, known, inside, w, h) {
    // interpolación empujar-tirar (rápida) + relajación para afinar
    const levels = [{ w, h, v: v.map((x, i) => x * known[i]), k: Float32Array.from(known) }];
    while (Math.max(levels.at(-1).w, levels.at(-1).h) > 1) {
      const L = levels.at(-1), nw = (L.w + 1) >> 1, nh = (L.h + 1) >> 1, nv = new Float32Array(nw * nh), nk = new Float32Array(nw * nh);
      for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const i = y * L.w + x, j = (y >> 1) * nw + (x >> 1); nv[j] += L.v[i]; nk[j] += L.k[i]; }
      for (let j = 0; j < nk.length; j++) if (nk[j] > 1) { nv[j] /= nk[j]; nk[j] = 1; }
      levels.push({ w: nw, h: nh, v: nv, k: nk });
    }
    for (let l = levels.length - 2; l >= 0; l--) { const A = levels[l], B = levels[l + 1]; for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) { const i = y * A.w + x; if (A.k[i] < 1) A.v[i] += (1 - A.k[i]) * B.v[(y >> 1) * B.w + (x >> 1)]; A.k[i] = 1; } }
    const o = levels[0].v, n = w * h > 250000 ? 60 : 200;
    for (let it = 0; it < n; it++) for (let y = 1; y < h - 1; y++) for (let x = 1 + ((y + it) & 1); x < w - 1; x += 2) { const i = y * w + x; if (inside[i]) o[i] += ((o[i - 1] + o[i + 1] + o[i - w] + o[i + w]) / 4 - o[i]) * 1.8; }
    return o;
  }

  function redEye(canvas, cx, cy, r, darken = 50) {
    const x0 = Math.max(0, Math.floor(cx - r)), y0 = Math.max(0, Math.floor(cy - r)), w = Math.min(canvas.width, Math.ceil(cx + r)) - x0, h = Math.min(canvas.height, Math.ceil(cy + r)) - y0; if (w < 1 || h < 1) return 0;
    const c = canvas.getContext('2d'), im = c.getImageData(x0, y0, w, h), d = im.data; let n = 0;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const e = Math.hypot(x + x0 - cx, y + y0 - cy) / r; if (e > 1) continue;
      const R0 = d[i], o = (d[i + 1] + d[i + 2]) / 2, red = (R0 - o) / Math.max(1, R0); if (R0 < 50 || red < 0.3) continue;
      const k = Math.min(1, (red - 0.3) * 5) * Math.min(1, (1 - e) * 4), v = o * (1 - darken / 100 * 0.7); d[i] += (v - d[i]) * k; d[i + 1] += (v - d[i + 1]) * k; d[i + 2] += (v - d[i + 2]) * k; n++;
    }
    c.putImageData(im, x0, y0); return n;
  }

  // ejecuta un trabajo pesado dejando que se pinte antes el aviso
  function busy(msg, fn) { UI.toast(msg, 60000); setTimeout(() => { try { fn(); } finally { UI.toast('Listo', 700); } }, 40); }
  function contentAwareFill() {
    if (!Selection.has()) return UI.toast('Selecciona primero la zona que quieres rellenar');
    if (!Layers.paintable()) return;
    busy('Rellenando según el contenido…', () => {
      const t = Layers.getEditCanvas(), m = nc(t.width, t.height), mc = m.getContext('2d'); mc.filter = 'blur(1px)'; mc.drawImage(Selection.getMask(), 0, 0); mc.filter = 'none'; mc.drawImage(Selection.getMask(), 0, 0);
      if (!fill(t, m)) return UI.toast('No hay suficiente imagen alrededor de la selección'); Layers.markEdited(); Canvas.composite(); Layers.commit('Rellenar según contenido');
    });
  }
  return { fill, seamless, redEye, busy, contentAwareFill };
})();
