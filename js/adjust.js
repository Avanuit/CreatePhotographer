// ─── Adjustments & Filters ─────────────────────────────────────────────────
// Diálogos con vista previa en vivo. Se aplican a la capa o máscara activa
// respetando la selección, como capa de ajuste o como filtro inteligente.

const Adjust = (() => {

  const clamp = (v, a = 0, b = 255) => v < a ? a : v > b ? b : v;
  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const L = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0, s = 0; const l = (max + min) / 2;
    if (max !== min) { const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min); h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    if (s === 0) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
  }
  const hex = h => Utils.hexToRgb(h.replace('#', ''));

  // ── LUT de curvas (interpolación cúbica monótona) ─────────────────────────
  function curveLUT(pts) {
    pts = [...pts].sort((a, b) => a[0] - b[0]);
    const n = pts.length, lut = new Uint8ClampedArray(256);
    if (n < 2) { for (let i = 0; i < 256; i++) lut[i] = i; return lut; }
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const dx = [], m = [], tan = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = xs[i + 1] - xs[i] || 1; m[i] = (ys[i + 1] - ys[i]) / dx[i]; }
    tan[0] = m[0]; tan[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) tan[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) { tan[i] = tan[i + 1] = 0; continue; }
      const a = tan[i] / m[i], b = tan[i + 1] / m[i], h = a * a + b * b;
      if (h > 9) { const t = 3 / Math.sqrt(h); tan[i] = t * a * m[i]; tan[i + 1] = t * b * m[i]; }
    }
    for (let x = 0; x < 256; x++) {
      if (x <= xs[0]) { lut[x] = ys[0]; continue; }
      if (x >= xs[n - 1]) { lut[x] = ys[n - 1]; continue; }
      let i = 0; while (x > xs[i + 1]) i++;
      const h = dx[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
      lut[x] = (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * tan[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * tan[i + 1];
    }
    return lut;
  }
  function levelsLUT(ib, g, iw, ob, ow) {
    const lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) { let v = (i - ib) / Math.max(1, iw - ib); v = clamp(v, 0, 1); v = Math.pow(v, 1 / g); lut[i] = ob + v * (ow - ob); }
    return lut;
  }
  const mapLUT = (d, lr, lg = lr, lb = lr) => { for (let i = 0; i < d.length; i += 4) { d[i] = lr[d[i]]; d[i + 1] = lg[d[i + 1]]; d[i + 2] = lb[d[i + 2]]; } };

  function histogram(d) {
    const h = { r: new Uint32Array(256), g: new Uint32Array(256), b: new Uint32Array(256), l: new Uint32Array(256) };
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] === 0) continue; h.r[d[i]]++; h.g[d[i + 1]]++; h.b[d[i + 2]]++; h.l[Math.round(L(d[i], d[i + 1], d[i + 2]))]++; }
    return h;
  }
  function autoRange(arr, clip = 0.001) {
    let total = 0; for (const v of arr) total += v;
    const lim = total * clip; let lo = 0, hi = 255, acc = 0;
    for (; lo < 255; lo++) { acc += arr[lo]; if (acc > lim) break; }
    acc = 0; for (; hi > 0; hi--) { acc += arr[hi]; if (acc > lim) break; }
    return [lo, Math.max(lo + 1, hi)];
  }

  // ── Operaciones de píxel (ImageData → in place) ───────────────────────────
  const PX = {
    brightnessContrast(d, p) {
      const b = p.brightness, c = p.contrast;
      const f = (259 * (c + 255)) / (255 * (259 - c));
      const lut = new Uint8ClampedArray(256);
      for (let i = 0; i < 256; i++) { let v = i + b * (b > 0 ? (255 - i) / 255 : i / 255); v = f * (v - 128) + 128; lut[i] = v; }
      mapLUT(d, lut);
    },
    levels(d, p) {
      const S = p.scopes || { [p.channel || 'rgb']: p }, one = k => S[k] ? levelsLUT(S[k].inBlack, S[k].gamma, S[k].inWhite, S[k].outBlack, S[k].outWhite) : null, all = one('rgb');
      const L3 = ['r', 'g', 'b'].map(k => { const a = one(k), o = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) { const v = a ? a[i] : i; o[i] = all ? all[v] : v; } return o; });
      mapLUT(d, ...L3);
    },
    curves(d, p) {
      const c = p.curves, rgb = curveLUT(c.rgb), r = curveLUT(c.r), g = curveLUT(c.g), b = curveLUT(c.b);
      for (let i = 0; i < d.length; i += 4) { d[i] = r[rgb[d[i]]]; d[i + 1] = g[rgb[d[i + 1]]]; d[i + 2] = b[rgb[d[i + 2]]]; }
    },
    exposure(d, p) {
      const k = Math.pow(2, p.exposure), lut = new Uint8ClampedArray(256);
      for (let i = 0; i < 256; i++) { let v = i / 255 * k + p.offset; v = Math.pow(clamp(v, 0, 1), 1 / p.gamma); lut[i] = v * 255; }
      mapLUT(d, lut);
    },
    vibrance(d, p) {
      const vib = p.vibrance / 100, sat = p.saturation / 100;
      for (let i = 0; i < d.length; i += 4) {
        let r = d[i], g = d[i + 1], b = d[i + 2];
        const mx = Math.max(r, g, b), avg = (r + g + b) / 3;
        const amt = ((Math.abs(mx - avg) * 2 / 255) * -vib) + vib;
        if (vib) { r += (mx - r) * amt * (r !== mx ? 1 : 0); g += (mx - g) * amt * (g !== mx ? 1 : 0); b += (mx - b) * amt * (b !== mx ? 1 : 0); }
        if (sat) { const l = L(r, g, b); r = l + (r - l) * (1 + sat); g = l + (g - l) * (1 + sat); b = l + (b - l) * (1 + sat); }
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
    },
    hueSat(d, p) {
      const S = p.scopes || { master: p }, M = S.master || { hue: 0, saturation: 0, lightness: 0 }, centers = { reds: 0, yellows: 1 / 6, greens: 2 / 6, cyans: 3 / 6, blues: 4 / 6, magentas: 5 / 6 };
      const rg = Object.keys(centers).filter(k => S[k] && (S[k].hue || S[k].saturation || S[k].lightness)).map(k => [centers[k], S[k]]);
      for (let i = 0; i < d.length; i += 4) {
        let [h, s, l] = rgb2hsl(d[i], d[i + 1], d[i + 2]), dh = M.hue, ds = M.saturation, dl = M.lightness;
        if (p.colorize) { h = ((M.hue + 360) % 360) / 360; s = (M.saturation + 100) / 200; ds = 0; }
        else {
          // cada rango cubre ±30° completos y cae hasta ±60°
          for (const [c, v] of rg) { const q = Math.abs(h - c), w = clamp(2 - Math.min(q, 1 - q) * 12, 0, 1) * (s > 0 ? 1 : 0); if (w) { dh += v.hue * w; ds += v.saturation * w; dl += v.lightness * w; } }
          h = (h + dh / 360 + 2) % 1; ds = clamp(ds, -100, 100) / 100; s = ds > 0 ? Math.min(1, s * (1 + ds * 2.2)) : s * (1 + ds);
        }
        dl = clamp(dl, -100, 100) / 100; l = dl > 0 ? l + (1 - l) * dl : l * (1 + dl);
        const o = hsl2rgb(h, clamp(s, 0, 1), clamp(l, 0, 1)); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2];
      }
    },
    colorBalance(d, p) {
      const T = [[p.sCR, p.sMG, p.sYB], [p.mCR, p.mMG, p.mYB], [p.hCR, p.hMG, p.hYB]];
      for (let i = 0; i < d.length; i += 4) {
        const l0 = L(d[i], d[i + 1], d[i + 2]) / 255;
        const ws = clamp(1 - l0 * 3, 0, 1) * 0.7 + 0.3 * (1 - l0), wh = clamp(l0 * 3 - 2, 0, 1) * 0.7 + 0.3 * l0, wm = 1 - Math.abs(l0 - 0.5) * 2;
        let r = d[i], g = d[i + 1], b = d[i + 2];
        [ws, wm, wh].forEach((w, k) => { r += T[k][0] * w * 0.6; g += T[k][1] * w * 0.6; b += T[k][2] * w * 0.6; });
        if (p.preserve) { const l1 = L(r, g, b), f = l0 * 255 - l1; r += f; g += f; b += f; }
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
    },
    blackWhite(d, p) {
      const W = [p.reds, p.yellows, p.greens, p.cyans, p.blues, p.magentas].map(v => v / 100);
      const tint = p.tint ? hex(p.tintColor) : null;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const [h, s] = rgb2hsl(r, g, b);
        const hh = h * 6, k = Math.floor(hh) % 6, f = hh - Math.floor(hh);
        const w = W[k] * (1 - f) + W[(k + 1) % 6] * f;
        let v = L(r, g, b) * (1 + (w - 0.5) * 1.6 * s);
        v = clamp(v);
        if (tint) { const t = v / 255; d[i] = v * 0.6 + tint.r * t * 0.4; d[i + 1] = v * 0.6 + tint.g * t * 0.4; d[i + 2] = v * 0.6 + tint.b * t * 0.4; }
        else d[i] = d[i + 1] = d[i + 2] = v;
      }
    },
    photoFilter(d, p) {
      const c = hex(p.color), k = p.density / 100;
      for (let i = 0; i < d.length; i += 4) {
        const l0 = L(d[i], d[i + 1], d[i + 2]);
        let r = d[i] * (1 - k) + d[i] * c.r / 255 * k, g = d[i + 1] * (1 - k) + d[i + 1] * c.g / 255 * k, b = d[i + 2] * (1 - k) + d[i + 2] * c.b / 255 * k;
        if (p.preserve) { const f = l0 - L(r, g, b); r += f; g += f; b += f; }
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
    },
    channelMixer(d, p) {
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const m = (R, G, B, C) => (r * R + g * G + b * B) / 100 + C * 2.55;
        if (p.mono) { const v = m(p.rr, p.rg, p.rb, p.rc); d[i] = d[i + 1] = d[i + 2] = v; }
        else { d[i] = m(p.rr, p.rg, p.rb, p.rc); d[i + 1] = m(p.gr, p.gg, p.gb, p.gc); d[i + 2] = m(p.br, p.bg, p.bb, p.bc); }
      }
    },
    invert(d) { for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } },
    desaturate(d) { for (let i = 0; i < d.length; i += 4) { const v = L(d[i], d[i + 1], d[i + 2]); d[i] = d[i + 1] = d[i + 2] = v; } },
    posterize(d, p) { const n = p.levels - 1, lut = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) lut[i] = Math.round(Math.round(i / 255 * n) / n * 255); mapLUT(d, lut); },
    threshold(d, p) { for (let i = 0; i < d.length; i += 4) { const v = L(d[i], d[i + 1], d[i + 2]) >= p.level ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; } },
    gradientMap(d, p) {
      const t = Gradients.lut(p.stops || [[0, p.from, 1], [1, p.to, 1]], p.reverse);
      for (let i = 0; i < d.length; i += 4) { const k = Math.round(L(d[i], d[i + 1], d[i + 2])) * 4; d[i] = t[k]; d[i + 1] = t[k + 1]; d[i + 2] = t[k + 2]; d[i + 3] = d[i + 3] * t[k + 3] / 255; }
    },
    selectiveColor(d, p) {
      // CMY+K por rango de color; en relativo, la corrección depende de la tinta que ya hay
      const S = p.scopes || { [p.range]: p }, act = Object.keys(S).filter(k => S[k].cyan || S[k].magenta || S[k].yellow || S[k].black).map(k => [k, S[k]]); if (!act.length) return;
      for (let i = 0; i < d.length; i += 4) {
        const c = [d[i], d[i + 1], d[i + 2]], mx = Math.max(...c), mn = Math.min(...c), md = c[0] + c[1] + c[2] - mx - mn, out = [...c];
        for (const [k, v] of act) {
          const top = { reds: 0, greens: 1, blues: 2 }[k], low = { cyans: 0, magentas: 1, yellows: 2 }[k];
          const w = top != null ? (c[top] === mx ? mx - md : 0) : low != null ? (c[low] === mn ? md - mn : 0) : k === 'whites' ? (mn > 128 ? (mn - 128) * 2 : 0) : k === 'blacks' ? (mx < 128 ? (128 - mx) * 2 : 0) : 255 - (Math.abs(mx - 127.5) + Math.abs(mn - 127.5));
          if (w <= 0) continue;
          [v.cyan, v.magenta, v.yellow].forEach((q, n) => { const ink = p.method === 'absolute' ? 1 : 1 - c[n] / 255, a = ((-1 - q / 100) * (v.black / 100) - q / 100) * ink; out[n] += clamp(a, -(c[n] / 255), 1 - c[n] / 255) * w; });
        }
        d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2];
      }
    },
    autoContrast(d) { const h = histogram(d); const [lo, hi] = autoRange(h.l, 0.002); mapLUT(d, levelsLUT(lo, 1, hi, 0, 255)); },
    autoTone(d) { const h = histogram(d); const R = autoRange(h.r), G = autoRange(h.g), B = autoRange(h.b); mapLUT(d, levelsLUT(R[0], 1, R[1], 0, 255), levelsLUT(G[0], 1, G[1], 0, 255), levelsLUT(B[0], 1, B[1], 0, 255)); },
    autoColor(d) {
      PX.autoTone(d);
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const l = L(d[i], d[i + 1], d[i + 2]); if (l > 60 && l < 200) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } }
      if (!n) return; const avg = (r + g + b) / (3 * n), kr = avg / (r / n), kg = avg / (g / n), kb = avg / (b / n);
      for (let i = 0; i < d.length; i += 4) { d[i] *= kr; d[i + 1] *= kg; d[i + 2] *= kb; }
    },
    equalize(d) {
      const h = histogram(d).l; let total = 0; for (const v of h) total += v; const lut = new Float32Array(256); let acc = 0;
      for (let i = 0; i < 256; i++) { acc += h[i]; lut[i] = acc / total * 255; }
      for (let i = 0; i < d.length; i += 4) { const l = L(d[i], d[i + 1], d[i + 2]) || 1, k = lut[Math.round(l)] / l; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    },
    addNoise(d, p) {
      const a = p.amount * 2.55;
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue;
        const gauss = () => p.gaussian ? (Math.random() + Math.random() + Math.random() - 1.5) * 1.6 : Math.random() * 2 - 1;
        if (p.mono) { const n = gauss() * a; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
        else { d[i] += gauss() * a; d[i + 1] += gauss() * a; d[i + 2] += gauss() * a; }
      }
    },
    solarize(d) { for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) if (d[i + c] > 127) d[i + c] = 255 - d[i + c]; },
  };

  // ── Filtros basados en canvas (reciben canvas fuente, devuelven canvas) ───
  function withCtx(src, fn) { const o = nc(src.width, src.height); const c = o.getContext('2d'); fn(c, o); return o; }
  function convolve(src, k, div = 1, off = 0, keepAlpha = true) {
    const w = src.width, h = src.height, sd = src.getContext('2d').getImageData(0, 0, w, h), s = sd.data;
    const out = new ImageData(w, h), d = out.data, n = Math.sqrt(k.length), half = n >> 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) {
        const sx = clamp(x + kx - half, 0, w - 1), sy = clamp(y + ky - half, 0, h - 1), i = (sy * w + sx) * 4, kv = k[ky * n + kx];
        r += s[i] * kv; g += s[i + 1] * kv; b += s[i + 2] * kv;
      }
      const o = (y * w + x) * 4; d[o] = r / div + off; d[o + 1] = g / div + off; d[o + 2] = b / div + off; d[o + 3] = keepAlpha ? s[o + 3] : 255;
    }
    return withCtx(src, c => c.putImageData(out, 0, 0));
  }
  // desenfoque con los píxeles del borde repetidos (sin halos transparentes)
  function blurCanvas(src, r) {
    const w = src.width, h = src.height, p = Math.max(1, Math.ceil(r * 3)), b = nc(w + p * 2, h + p * 2), c = b.getContext('2d');
    c.drawImage(src, p, p);
    c.drawImage(src, 0, 0, 1, h, 0, p, p, h); c.drawImage(src, w - 1, 0, 1, h, w + p, p, p, h); c.drawImage(b, 0, p, w + p * 2, 1, 0, 0, w + p * 2, p); c.drawImage(b, 0, h + p - 1, w + p * 2, 1, 0, h + p, w + p * 2, p);
    return withCtx(src, x => { x.filter = `blur(${r}px)`; x.drawImage(b, -p, -p); });
  }
  function sampler(sd, w, h) {
    const s = sd.data;
    return (x, y, o, d) => {
      x = clamp(x, 0, w - 1.001); y = clamp(y, 0, h - 1.001);
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i00 = (y0 * w + x0) * 4, i10 = i00 + 4, i01 = i00 + w * 4, i11 = i01 + 4;
      for (let c = 0; c < 4; c++) d[o + c] = (s[i00 + c] * (1 - fx) + s[i10 + c] * fx) * (1 - fy) + (s[i01 + c] * (1 - fx) + s[i11 + c] * fx) * fy;
    };
  }
  function distort(src, map) {
    const w = src.width, h = src.height, sd = src.getContext('2d').getImageData(0, 0, w, h);
    const out = new ImageData(w, h), d = out.data, sample = sampler(sd, w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [sx, sy] = map(x, y, w, h); sample(sx, sy, (y * w + x) * 4, d); }
    return withCtx(src, c => c.putImageData(out, 0, 0));
  }
  function rankFilter(src, r, mode) {
    const w = src.width, h = src.height, s = src.getContext('2d').getImageData(0, 0, w, h).data, out = new ImageData(w, h), d = out.data; r = Math.round(r);
    if (mode !== 'median') {
      // mínimo/máximo por ejes separados
      const f = mode === 'min' ? Math.min : Math.max, t = new Uint8ClampedArray(s.length);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let v = s[(y * w + x) * 4 + c]; for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k++) v = f(v, s[(y * w + k) * 4 + c]); t[(y * w + x) * 4 + c] = v; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; for (let c = 0; c < 3; c++) { let v = t[o + c]; for (let k = Math.max(0, y - r), e = Math.min(h - 1, y + r); k <= e; k++) v = f(v, t[(k * w + x) * 4 + c]); d[o + c] = v; } d[o + 3] = s[o + 3]; }
    } else {
      // mediana con histograma deslizante
      const half = ((2 * r + 1) ** 2) >> 1, H = [0, 1, 2].map(() => new Uint16Array(256));
      const add = (x, y, n) => { const i = (clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)) * 4; H[0][s[i]] += n; H[1][s[i + 1]] += n; H[2][s[i + 2]] += n; };
      for (let y = 0; y < h; y++) {
        H.forEach(a => a.fill(0)); for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) add(ox, y + oy, 1);
        for (let x = 0; x < w; x++) {
          if (x) for (let oy = -r; oy <= r; oy++) { add(x - r - 1, y + oy, -1); add(x + r, y + oy, 1); }
          const o = (y * w + x) * 4; for (let c = 0; c < 3; c++) { let n = 0, v = 0; while ((n += H[c][v]) <= half) v++; d[o + c] = v; } d[o + 3] = s[o + 3];
        }
      }
    }
    return withCtx(src, c => c.putImageData(out, 0, 0));
  }

  const CF = {
    gaussianBlur: (src, p) => blurCanvas(src, p.radius),
    boxBlur: (src, p) => blurCanvas(src, p.radius * 0.6),
    motionBlur: (src, p) => withCtx(src, c => {
      const n = Math.max(2, Math.round(p.distance / 1.5)), a = p.angle * Math.PI / 180;
      c.globalAlpha = 1;
      for (let i = 0; i < n; i++) { const t = (i / (n - 1) - 0.5) * p.distance; c.globalAlpha = 1 / (i + 1); c.drawImage(src, Math.cos(a) * t, -Math.sin(a) * t); }
    }),
    radialBlur: (src, p) => withCtx(src, c => {
      const n = 16, cx = src.width / 2, cy = src.height / 2;
      for (let i = 0; i < n; i++) {
        c.save(); c.globalAlpha = 1 / (i + 1); c.translate(cx, cy);
        if (p.method === 'spin') c.rotate((i / n - 0.5) * p.amount * Math.PI / 180);
        else { const k = 1 + (i / n) * p.amount / 200; c.scale(k, k); }
        c.drawImage(src, -cx, -cy); c.restore();
      }
    }),
    unsharpMask: (src, p) => {
      const b = blurCanvas(src, p.radius), w = src.width, h = src.height;
      const sd = src.getContext('2d').getImageData(0, 0, w, h), bd = b.getContext('2d').getImageData(0, 0, w, h).data, d = sd.data, k = p.amount / 100;
      for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) { const diff = d[i + c] - bd[i + c]; if (Math.abs(diff) >= p.threshold) d[i + c] = clamp(d[i + c] + diff * k); }
      return withCtx(src, c => c.putImageData(sd, 0, 0));
    },
    highPass: (src, p) => {
      const b = blurCanvas(src, p.radius), w = src.width, h = src.height;
      const sd = src.getContext('2d').getImageData(0, 0, w, h), bd = b.getContext('2d').getImageData(0, 0, w, h).data, d = sd.data;
      for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = clamp(128 + d[i + c] - bd[i + c]);
      return withCtx(src, c => c.putImageData(sd, 0, 0));
    },
    sharpen: src => convolve(src, [0, -1, 0, -1, 5, -1, 0, -1, 0]),
    sharpenMore: src => convolve(src, [-1, -1, -1, -1, 9, -1, -1, -1, -1]),
    findEdges: src => { const e = convolve(src, [-1, -1, -1, -1, 8, -1, -1, -1, -1]); const c = e.getContext('2d'), id = c.getImageData(0, 0, e.width, e.height); PX.invert(id.data); c.putImageData(id, 0, 0); return e; },
    emboss: (src, p) => {
      const a = p.angle * Math.PI / 180, dx = Math.round(Math.cos(a)), dy = Math.round(-Math.sin(a)), k = new Array(9).fill(0);
      k[4] = 1; k[(1 + dy) * 3 + 1 + dx] = p.amount / 100 * 2; k[(1 - dy) * 3 + 1 - dx] = -p.amount / 100 * 2;
      const e = convolve(src, k, 1, 0); const c = e.getContext('2d'), id = c.getImageData(0, 0, e.width, e.height), d = id.data;
      for (let i = 0; i < d.length; i += 4) { const v = clamp(L(d[i], d[i + 1], d[i + 2]) - 128 + 128 * (p.height / 10)); d[i] = d[i + 1] = d[i + 2] = v; }
      c.putImageData(id, 0, 0); return e;
    },
    median: (src, p) => rankFilter(src, p.radius, 'median'),
    minimum: (src, p) => rankFilter(src, p.radius, 'min'),
    maximum: (src, p) => rankFilter(src, p.radius, 'max'),
    mosaic: (src, p) => withCtx(src, c => {
      const s = p.cell, w = Math.ceil(src.width / s), h = Math.ceil(src.height / s), small = nc(w, h);
      small.getContext('2d').drawImage(src, 0, 0, w, h); c.imageSmoothingEnabled = false; c.drawImage(small, 0, 0, w * s, h * s);
    }),
    twirl: (src, p) => distort(src, (x, y, w, h) => {
      const cx = w / 2, cy = h / 2, dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy), R = Math.min(w, h) / 2;
      if (r >= R) return [x, y];
      const t = (1 - r / R) ** 2 * p.angle * Math.PI / 180, ca = Math.cos(t), sa = Math.sin(t);
      return [cx + dx * ca - dy * sa, cy + dx * sa + dy * ca];
    }),
    spherize: (src, p) => distort(src, (x, y, w, h) => {
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2, dx = (x - cx) / R, dy = (y - cy) / R, r = Math.hypot(dx, dy);
      if (r >= 1 || r === 0) return [x, y];
      const k = p.amount / 100, nr = k >= 0 ? Math.pow(r, 1 + k) : Math.pow(r, 1 / (1 - k));
      return [cx + dx / r * nr * R, cy + dy / r * nr * R];
    }),
    ripple: (src, p) => distort(src, (x, y) => [x + Math.sin(y / p.size * Math.PI * 2) * p.amount, y + Math.sin(x / p.size * Math.PI * 2) * p.amount]),
    polar: (src, p) => distort(src, (x, y, w, h) => {
      if (p.mode === 'toPolar') { const cx = w / 2, cy = h / 2, a = Math.atan2(x - cx, cy - y), r = Math.hypot(x - cx, y - cy); return [((a / (Math.PI * 2) + 1) % 1) * w, r / Math.min(cx, cy) * h]; }
      const a = x / w * Math.PI * 2, r = y / h * Math.min(w, h) / 2; return [w / 2 + Math.sin(a) * r, h / 2 - Math.cos(a) * r];
    }),
    offset: (src, p) => withCtx(src, c => {
      const w = src.width, h = src.height, ox = ((p.h % w) + w) % w, oy = ((p.v % h) + h) % h;
      if (p.wrap) for (const ix of [ox - w, ox]) for (const iy of [oy - h, oy]) c.drawImage(src, ix, iy);
      else c.drawImage(src, p.h, p.v);
    }),
    vignette: (src, p) => withCtx(src, c => {
      c.drawImage(src, 0, 0); const w = src.width, h = src.height;
      const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * p.midpoint / 100 * 0.6, w / 2, h / 2, Math.hypot(w, h) / 2);
      const v = p.amount < 0 ? 0 : 255;
      g.addColorStop(0, `rgba(${v},${v},${v},0)`); g.addColorStop(1, `rgba(${v},${v},${v},${Math.abs(p.amount) / 100})`);
      c.globalCompositeOperation = 'source-atop'; c.fillStyle = g; c.fillRect(0, 0, w, h);
    }),
    clouds: (src, p) => {
      const w = src.width, h = src.height, a = hex(ColorWheel.getFgColor()), b = hex(ColorWheel.getBgColor());
      const out = new ImageData(w, h), d = out.data, seed = Math.random() * 1000;
      const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7 + seed) * 43758.5453; return s - Math.floor(s); };
      const noise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
        return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v; };
      const sc = p.scale / 100 * 0.012;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let f = 0, amp = 0.5, fr = 1; for (let o = 0; o < 6; o++) { f += noise(x * sc * fr, y * sc * fr) * amp; amp *= 0.5; fr *= 2; }
        const i = (y * w + x) * 4; d[i] = a.r + (b.r - a.r) * f; d[i + 1] = a.g + (b.g - a.g) * f; d[i + 2] = a.b + (b.b - a.b) * f; d[i + 3] = 255;
      }
      return withCtx(src, c => c.putImageData(out, 0, 0));
    },
    shadowsHighlights: (src, p) => {
      const w = src.width, h = src.height, blur = blurCanvas(src, p.radius);
      const sd = src.getContext('2d').getImageData(0, 0, w, h), d = sd.data, bd = blur.getContext('2d').getImageData(0, 0, w, h).data;
      const S = p.shadows / 100, H = p.highlights / 100;
      for (let i = 0; i < d.length; i += 4) {
        const l = L(bd[i], bd[i + 1], bd[i + 2]) / 255, ws = (1 - l) ** 2 * S, wh = l ** 2 * H;
        for (let c = 0; c < 3; c++) { let v = d[i + c] / 255; v = v + (1 - v) * ws * 0.9; v = v * (1 - wh * 0.6); d[i + c] = v * 255; }
      }
      return withCtx(src, c => c.putImageData(sd, 0, 0));
    },
  };

  // ── Catálogo (título, parámetros, implementación) ─────────────────────────
  const R = (id, label, min, max, value, step = 1, unit = '') => ({ id, label, type: 'range', min, max, value, step, unit });
  const C = (id, label, value) => ({ id, label, type: 'check', value });
  const S = (id, label, options, value) => ({ id, label, type: 'select', options, value });
  const K = (id, label, value) => ({ id, label, type: 'color', value });

  const G = p => ({ ...p, global: true });     // parámetro común a todos los ámbitos

  const CATALOG = {
    brightnessContrast: { title: 'Brillo/Contraste', px: 'brightnessContrast', params: [R('brightness', 'Brillo', -150, 150, 0), R('contrast', 'Contraste', -100, 100, 0)] },
    levels: { title: 'Niveles', px: 'levels', special: 'levels', scope: { id: 'channel', label: 'Canal', options: [['rgb', 'RGB'], ['r', 'Rojo'], ['g', 'Verde'], ['b', 'Azul']] }, params: [R('inBlack', 'Entrada: negros', 0, 253, 0), R('gamma', 'Gamma (medios)', 0.1, 9.99, 1, 0.01), R('inWhite', 'Entrada: blancos', 2, 255, 255), R('outBlack', 'Salida: negros', 0, 255, 0), R('outWhite', 'Salida: blancos', 0, 255, 255)] },
    curves: { title: 'Curvas', px: 'curves', special: 'curves', params: [] },
    exposure: { title: 'Exposición', px: 'exposure', params: [R('exposure', 'Exposición', -5, 5, 0, 0.01), R('offset', 'Desplazamiento', -0.5, 0.5, 0, 0.001), R('gamma', 'Corrección gamma', 0.1, 4, 1, 0.01)] },
    vibrance: { title: 'Intensidad', px: 'vibrance', params: [R('vibrance', 'Intensidad', -100, 100, 0), R('saturation', 'Saturación', -100, 100, 0)] },
    hueSat: { title: 'Tono/Saturación', px: 'hueSat', scope: { id: 'range', label: 'Editar', options: [['master', 'Todos'], ['reds', 'Rojos'], ['yellows', 'Amarillos'], ['greens', 'Verdes'], ['cyans', 'Cianes'], ['blues', 'Azules'], ['magentas', 'Magentas']] }, params: [R('hue', 'Tono', -180, 180, 0), R('saturation', 'Saturación', -100, 100, 0), R('lightness', 'Luminosidad', -100, 100, 0), G(C('colorize', 'Colorear', false))] },
    colorBalance: { title: 'Equilibrio de color', px: 'colorBalance', params: [
      R('sCR', 'Sombras · Cian ↔ Rojo', -100, 100, 0), R('sMG', 'Sombras · Magenta ↔ Verde', -100, 100, 0), R('sYB', 'Sombras · Amarillo ↔ Azul', -100, 100, 0),
      R('mCR', 'Medios · Cian ↔ Rojo', -100, 100, 0), R('mMG', 'Medios · Magenta ↔ Verde', -100, 100, 0), R('mYB', 'Medios · Amarillo ↔ Azul', -100, 100, 0),
      R('hCR', 'Iluminaciones · Cian ↔ Rojo', -100, 100, 0), R('hMG', 'Iluminaciones · Magenta ↔ Verde', -100, 100, 0), R('hYB', 'Iluminaciones · Amarillo ↔ Azul', -100, 100, 0),
      C('preserve', 'Conservar luminosidad', true)] },
    blackWhite: { title: 'Blanco y negro', px: 'blackWhite', params: [R('reds', 'Rojos', -200, 300, 40), R('yellows', 'Amarillos', -200, 300, 60), R('greens', 'Verdes', -200, 300, 40), R('cyans', 'Cianes', -200, 300, 60), R('blues', 'Azules', -200, 300, 20), R('magentas', 'Magentas', -200, 300, 80), C('tint', 'Matiz', false), K('tintColor', 'Color del matiz', '#e1c39b')] },
    photoFilter: { title: 'Filtro de fotografía', px: 'photoFilter', params: [K('color', 'Color', '#ec8a00'), R('density', 'Densidad', 1, 100, 25, 1, '%'), C('preserve', 'Conservar luminosidad', true)] },
    channelMixer: { title: 'Mezclador de canales', px: 'channelMixer', params: [
      R('rr', 'Rojo ← R', -200, 200, 100, 1, '%'), R('rg', 'Rojo ← G', -200, 200, 0, 1, '%'), R('rb', 'Rojo ← B', -200, 200, 0, 1, '%'), R('rc', 'Rojo · constante', -100, 100, 0, 1, '%'),
      R('gr', 'Verde ← R', -200, 200, 0, 1, '%'), R('gg', 'Verde ← G', -200, 200, 100, 1, '%'), R('gb', 'Verde ← B', -200, 200, 0, 1, '%'), R('gc', 'Verde · constante', -100, 100, 0, 1, '%'),
      R('br', 'Azul ← R', -200, 200, 0, 1, '%'), R('bg', 'Azul ← G', -200, 200, 0, 1, '%'), R('bb', 'Azul ← B', -200, 200, 100, 1, '%'), R('bc', 'Azul · constante', -100, 100, 0, 1, '%'),
      C('mono', 'Monocromo (usa la fila roja)', false)] },
    selectiveColor: { title: 'Corrección selectiva', px: 'selectiveColor', scope: { id: 'range', label: 'Colores', options: [['reds', 'Rojos'], ['yellows', 'Amarillos'], ['greens', 'Verdes'], ['cyans', 'Cianes'], ['blues', 'Azules'], ['magentas', 'Magentas'], ['whites', 'Blancos'], ['neutrals', 'Neutros'], ['blacks', 'Negros']] }, params: [R('cyan', 'Cian', -100, 100, 0, 1, '%'), R('magenta', 'Magenta', -100, 100, 0, 1, '%'), R('yellow', 'Amarillo', -100, 100, 0, 1, '%'), R('black', 'Negro', -100, 100, 0, 1, '%'), G(S('method', 'Método', [['relative', 'Relativo'], ['absolute', 'Absoluto']], 'relative'))] },
    shadowsHighlights: { title: 'Sombras/Iluminaciones', cf: 'shadowsHighlights', params: [R('shadows', 'Sombras', 0, 100, 35, 1, '%'), R('highlights', 'Iluminaciones', 0, 100, 0, 1, '%'), R('radius', 'Radio', 2, 100, 30, 1, 'px')] },
    posterize: { title: 'Posterizar', px: 'posterize', params: [R('levels', 'Niveles', 2, 64, 4)] },
    threshold: { title: 'Umbral', px: 'threshold', params: [R('level', 'Nivel de umbral', 1, 255, 128)] },
    gradientMap: { title: 'Mapa de degradado', px: 'gradientMap', params: [{ id: 'stops', label: 'Degradado', type: 'gradient', value: [[0, '#000000', 1], [1, '#ffffff', 1]] }, C('reverse', 'Invertir', false)] },
    // filtros
    gaussianBlur: { title: 'Desenfoque gaussiano', cf: 'gaussianBlur', free: true, params: [R('radius', 'Radio', 0.1, 100, 4, 0.1, 'px')] },
    boxBlur: { title: 'Desenfoque de cuadro', cf: 'boxBlur', free: true, params: [R('radius', 'Radio', 1, 100, 6, 1, 'px')] },
    motionBlur: { title: 'Desenfoque de movimiento', cf: 'motionBlur', free: true, params: [R('angle', 'Ángulo', -180, 180, 0, 1, '°'), R('distance', 'Distancia', 2, 300, 20, 1, 'px')] },
    radialBlur: { title: 'Desenfoque radial', cf: 'radialBlur', free: true, params: [R('amount', 'Cantidad', 1, 100, 12), S('method', 'Método', [['zoom', 'Zoom'], ['spin', 'Giro']], 'zoom')] },
    unsharpMask: { title: 'Máscara de enfoque', cf: 'unsharpMask', params: [R('amount', 'Cantidad', 1, 500, 100, 1, '%'), R('radius', 'Radio', 0.1, 50, 1.5, 0.1, 'px'), R('threshold', 'Umbral', 0, 255, 0)] },
    highPass: { title: 'Paso alto', cf: 'highPass', params: [R('radius', 'Radio', 0.1, 100, 6, 0.1, 'px')] },
    addNoise: { title: 'Añadir ruido', px: 'addNoise', params: [R('amount', 'Cantidad', 0.1, 100, 12, 0.1, '%'), C('gaussian', 'Gaussiano', true), C('mono', 'Monocromático', false)] },
    median: { title: 'Mediana', cf: 'median', params: [R('radius', 'Radio', 1, 30, 1, 1, 'px')] },
    minimum: { title: 'Mínimo', cf: 'minimum', params: [R('radius', 'Radio', 1, 30, 1, 1, 'px')] },
    maximum: { title: 'Máximo', cf: 'maximum', params: [R('radius', 'Radio', 1, 30, 1, 1, 'px')] },
    mosaic: { title: 'Mosaico', cf: 'mosaic', params: [R('cell', 'Tamaño de celda', 2, 200, 12, 1, 'px')] },
    emboss: { title: 'Relieve', cf: 'emboss', params: [R('angle', 'Ángulo', -180, 180, 135, 1, '°'), R('height', 'Altura', 1, 10, 3), R('amount', 'Cantidad', 1, 500, 100, 1, '%')] },
    twirl: { title: 'Molinete', cf: 'twirl', free: true, params: [R('angle', 'Ángulo', -999, 999, 180, 1, '°')] },
    spherize: { title: 'Esferizar', cf: 'spherize', free: true, params: [R('amount', 'Cantidad', -100, 100, 60, 1, '%')] },
    pinch: { title: 'Pellizcar', cf: 'spherize', free: true, params: [R('amount', 'Cantidad', -100, 100, -50, 1, '%')] },
    ripple: { title: 'Rizo', cf: 'ripple', free: true, params: [R('amount', 'Cantidad', 1, 60, 8, 1, 'px'), R('size', 'Tamaño de onda', 4, 200, 40, 1, 'px')] },
    polar: { title: 'Coordenadas polares', cf: 'polar', free: true, params: [S('mode', 'Conversión', [['toPolar', 'Rectangular a polar'], ['toRect', 'Polar a rectangular']], 'toPolar')] },
    offset: { title: 'Desplazamiento', cf: 'offset', free: true, params: [R('h', 'Horizontal', -2000, 2000, 100, 1, 'px'), R('v', 'Vertical', -2000, 2000, 0, 1, 'px'), C('wrap', 'Dar la vuelta', true)] },
    vignette: { title: 'Corrección de lente · Viñeta', cf: 'vignette', params: [R('amount', 'Cantidad', -100, 100, -60), R('midpoint', 'Punto medio', 0, 100, 50)] },
    clouds: { title: 'Nubes', cf: 'clouds', free: true, params: [R('scale', 'Escala', 10, 400, 100, 1, '%')] },
  };
  const INSTANT = {
    invert: { title: 'Invertir', px: 'invert' }, desaturate: { title: 'Desaturar', px: 'desaturate' }, equalize: { title: 'Ecualizar', px: 'equalize' },
    autoTone: { title: 'Tono automático', px: 'autoTone' }, autoContrast: { title: 'Contraste automático', px: 'autoContrast' }, autoColor: { title: 'Color automático', px: 'autoColor' },
    sharpen: { title: 'Enfocar', cf: 'sharpen' }, sharpenMore: { title: 'Enfocar más', cf: 'sharpenMore' }, findEdges: { title: 'Hallar bordes', cf: 'findEdges' }, solarize: { title: 'Solarizar', px: 'solarize' },
  };

  // ── Aplicación ────────────────────────────────────────────────────────────
  const jc = o => JSON.parse(JSON.stringify(o)), defOf = key => CATALOG[key] || INSTANT[key];
  const copyOf = c => { const o = nc(c.width, c.height); o.getContext('2d').drawImage(c, 0, 0); return o; };
  // valores por defecto, completados con los que se pasen
  function defaults(key, given) {
    const def = defOf(key), v = {}, P = def.params || [];
    if (def.scope) { v.scopes = {}; def.scope.options.forEach(([k]) => { v.scopes[k] = Object.fromEntries(P.filter(p => !p.global).map(p => [p.id, p.value])); }); P.filter(p => p.global).forEach(p => { v[p.id] = p.value; }); }
    else P.forEach(p => { v[p.id] = jc(p.value); });
    if (def.special === 'curves') v.curves = Object.fromEntries(['rgb', 'r', 'g', 'b'].map(k => [k, [[0, 0], [255, 255]]]));
    if (given) { const g = jc(given); if (def.scope && !g.scopes) { const o = {}; P.filter(p => !p.global).forEach(p => { if (g[p.id] != null) o[p.id] = g[p.id]; }); Object.assign(v.scopes[g[def.scope.id] || def.scope.options[0][0]], o); } Object.assign(v, g); }
    return v;
  }
  // resultado de un ajuste o filtro sobre un canvas (no toca el original)
  function process(key, canvas, params = {}, clipAlpha) {
    const def = defOf(key); let r;
    if (def.cf) r = CF[def.cf](canvas, params);
    else { r = nc(canvas.width, canvas.height); const id = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height); PX[def.px](id.data, params); r.getContext('2d').putImageData(id, 0, 0); }
    // salvo los que desplazan píxeles, los filtros no pintan donde la capa es transparente
    if (def.cf && (!def.free || clipAlpha)) { if (r === canvas) r = copyOf(r); const t = r.getContext('2d'); t.save(); t.globalCompositeOperation = 'destination-in'; t.drawImage(canvas, 0, 0); t.restore(); }
    return r;
  }
  function adjustPixels(key, data, params) { PX[defOf(key).px](data, params); }
  function put(target, src) { const t = target.getContext('2d'); t.save(); t.globalCompositeOperation = 'copy'; t.drawImage(src, 0, 0); t.restore(); }

  // Una sesión sabe aplicar unos parámetros, deshacerlos y confirmarlos: sobre
  // píxeles, sobre una capa de ajuste o sobre un filtro inteligente.
  function session(key, on) {
    const def = defOf(key), l = on?.layer || Layers.getActive();
    if (on?.layer && l.adj) {
      const before = jc(l.adj.params);
      return { start: l.adj.params, hist: () => Canvas.flattenedCanvas(), apply: p => { l.adj.params = jc(p); Canvas.composite(); }, revert: () => { l.adj.params = before; Canvas.composite(); }, commit: () => Layers.commit(def.title), live: true };
    }
    if (l.smart && Layers.getEditTarget() !== 'mask') {
      const list = l.filters || (l.filters = []), fresh = on?.filter == null, i = fresh ? list.push({ key, params: {}, on: true }) - 1 : on.filter, before = jc(list[i].params);
      const draw = () => { Layers.runFilters(l); Canvas.composite(); };
      return { start: fresh ? null : before, hist: () => l.canvas, apply: p => { list[i].params = jc(p); list[i].on = true; draw(); }, revert: () => { if (fresh) list.splice(i, 1); else list[i].params = before; draw(); }, commit: () => Layers.commit((fresh ? 'Filtro inteligente: ' : 'Editar filtro: ') + def.title), live: true };
    }
    if (!Layers.paintable()) return null;
    const target = Layers.getEditCanvas(), base = copyOf(target), mask = Layers.getEditTarget() === 'mask';
    const revert = () => { put(target, base); if (mask) Layers.markEdited(); Canvas.composite(); };
    return { hist: () => base, apply: p => { put(target, process(key, base, p, l.lockAlpha && !mask)); if (Selection.has()) Selection.clipResult(target, base); if (mask) Layers.markEdited(); Canvas.composite(); }, revert, commit: () => Layers.commit(def.title) };
  }

  let last = null;                               // último filtro aplicado
  function finish(key, params) { last = { key, params: jc(params) }; if (typeof Actions !== 'undefined') Actions.rec('adj', { key, params: jc(params) }); }
  function apply(key, params) { const s = session(key); if (!s) return false; const p = defaults(key, params); s.apply(p); s.commit(); finish(key, p); return true; }
  function instant(key) { if (INSTANT[key]) apply(key, {}); }
  function repeat() { if (!last) return UI.toast('Todavía no has aplicado ningún filtro'); apply(last.key, last.params); }
  // Edición › Transición: mezcla el último paso con el estado anterior
  function fade() {
    const st = History.getSteps(), i = History.getCursor(), l = Layers.getActive(), prev = st[i - 1]?.data.layers.find(q => q.id === l.id);
    if (!prev || Layers.isLive(l) || Layers.getEditTarget() === 'mask' || prev.canvas.width !== l.canvas.width || prev.canvas.height !== l.canvas.height) return UI.toast('No hay ningún cambio de píxeles que atenuar en esta capa');
    const now = copyOf(l.canvas), draw = v => { put(l.canvas, prev.canvas); Blend.draw(l.canvas.getContext('2d'), now, v.m, v.o / 100); Canvas.composite(); };
    UI.dialog({ title: 'Transición · ' + st[i].label, side: true, fields: [{ id: 'o', label: 'Opacidad', type: 'range', min: 0, max: 100, value: 100 }, { id: 'm', label: 'Modo', type: 'select', options: UI.BLENDS, value: 'source-over' }], onInput: draw, ok: v => { draw(v); Layers.commit('Transición'); }, onCancel: () => { put(l.canvas, now); Canvas.composite(); } });
  }

  // ── Diálogo con vista previa ──────────────────────────────────────────────
  let dlg = null;
  const lastParams = {};

  function open(key, on) {
    if (dlg) return; const def = CATALOG[key]; if (!def) return;
    const ses = session(key, on); if (!ses) return;
    let params = defaults(key, ses.start || lastParams[key]), scope = def.scope?.options[0][0];
    const bag = p => def.scope && !p.global ? params.scopes[scope] : params;
    const hc = ses.hist(), hist = histogram(hc.getContext('2d').getImageData(0, 0, hc.width, hc.height).data);
    const list = () => def.params.map(p => fieldHTML(typeof p.options === 'function' ? { ...p, options: p.options() } : p, bag(p)[p.id])).join('');

    const wrap = document.createElement('div');
    wrap.className = 'modal adj-modal';
    wrap.innerHTML = `<div class="modal-box adj-box" role="dialog" aria-label="${def.title}">
      <h2>${def.title}</h2>${def.note ? `<p class="dlg-note">${def.note}</p>` : ''}
      ${def.scope ? `<label class="adj-row"><span>${def.scope.label}</span><select data-scope>${def.scope.options.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>` : ''}
      <div class="adj-special"></div>
      <div class="adj-params">${list()}</div>
      <div class="modal-actions">
        <label class="adj-preview"><input type="checkbox" checked> Vista previa</label>
        <button class="btn-secondary" data-r>Restablecer</button>
        <button class="btn-secondary" data-c>Cancelar</button>
        <button class="btn-primary" data-o>OK</button>
      </div></div>`;
    document.body.appendChild(wrap); dlg = wrap;
    const preview = wrap.querySelector('.adj-preview input'), box = wrap.querySelector('.adj-params'), sp = wrap.querySelector('.adj-special');
    let timer = 0, cost = 0;
    const now = () => { if (preview.checked) { const t = performance.now(); ses.apply(params); cost = performance.now() - t; } else ses.revert(); };
    // los filtros lentos esperan a que se suelte el control
    const update = () => { clearTimeout(timer); timer = setTimeout(now, cost > 120 ? 180 : 12); };

    box.addEventListener('input', e => {
      const el = e.target, id = el.dataset.p || el.dataset.v; if (!id) return;
      const p = def.params.find(q => q.id === id); let v = p.type === 'check' ? el.checked : p.type === 'range' ? parseFloat(el.value) : el.value; if (p.type === 'range' && isNaN(v)) return;
      bag(p)[id] = v; if (p.type === 'range') box.querySelectorAll(`[data-p="${id}"],[data-v="${id}"]`).forEach(x => { if (x !== el) x.value = v; });
      drawHist(); update();
    });
    box.addEventListener('click', e => {
      const g = e.target.closest('[data-g]'); if (g) { const p = def.params.find(q => q.id === g.dataset.g); Gradients.edit(params[p.id], st => { params[p.id] = st; g.firstElementChild.style.background = Gradients.css(st); update(); }); }
      const f = e.target.closest('[data-file]'); if (f) { const p = def.params.find(q => q.id === f.dataset.file), i = document.createElement('input'); i.type = 'file'; i.accept = p.accept; i.onchange = async () => { try { params[p.id] = p.read(await i.files[0].text()); f.textContent = i.files[0].name; update(); } catch (_) { UI.toast('No se pudo leer ese archivo'); } }; i.click(); }
    });
    wrap.querySelector('[data-scope]')?.addEventListener('change', e => { scope = e.target.value; box.innerHTML = list(); drawHist(); });

    // gráficos especiales
    let drawHist = () => {};
    if (def.special === 'levels') {
      sp.innerHTML = '<canvas width="256" height="110" class="adj-hist"></canvas><div class="adj-tools"><button class="btn-secondary" data-auto>Automático</button></div>';
      const g = sp.querySelector('canvas').getContext('2d');
      drawHist = () => {
        const arr = scope === 'rgb' ? hist.l : hist[scope], v = params.scopes[scope];
        const max = Math.max(...arr) || 1; g.clearRect(0, 0, 256, 110);
        g.fillStyle = { rgb: '#ece8e1', r: '#ff6b6b', g: '#6bd36b', b: '#6ba8ff' }[scope];
        for (let i = 0; i < 256; i++) { const q = Math.sqrt(arr[i] / max) * 104; g.fillRect(i, 110 - q, 1, q); }
        g.fillStyle = 'rgba(90,169,255,.25)'; g.fillRect(0, 0, v.inBlack, 110); g.fillRect(v.inWhite, 0, 256 - v.inWhite, 110);
      };
      sp.querySelector('[data-auto]').addEventListener('click', () => { ['r', 'g', 'b'].forEach(k => { const [lo, hi] = autoRange(hist[k]); Object.assign(params.scopes[k], { inBlack: lo, inWhite: hi }); }); box.innerHTML = list(); drawHist(); update(); });
      drawHist();
    }
    if (def.special === 'curves') buildCurves(sp, params, hist, update);

    const close = commit => {
      clearTimeout(timer);
      if (commit) { ses.apply(params); lastParams[key] = jc(params); ses.commit(); if (!on?.layer) finish(key, params); } else ses.revert();
      wrap.remove(); dlg = null;
      document.removeEventListener('keydown', onKey, true); UI.renderLayersList();
    };
    const onKey = e => { if (document.querySelector('.modal.dlg-top')) return; if (e.key === 'Escape') { e.stopPropagation(); close(false); } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'TEXTAREA') { e.stopPropagation(); e.preventDefault(); close(true); } };
    document.addEventListener('keydown', onKey, true);
    preview.addEventListener('change', now);
    wrap.querySelector('[data-o]').addEventListener('click', () => close(true));
    wrap.querySelector('[data-c]').addEventListener('click', () => close(false));
    wrap.querySelector('[data-r]').addEventListener('click', () => {
      params = defaults(key); box.innerHTML = list();
      if (def.special === 'curves') { sp.innerHTML = ''; buildCurves(sp, params, hist, update); }
      drawHist(); update();
    });
    if (def.params.length || def.special) update();
  }

  function fieldHTML(p, v) {
    if (p.type === 'range') return `<label class="adj-row"><span>${p.label}</span><input type="range" data-p="${p.id}" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}"><input type="number" class="adj-num" data-v="${p.id}" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}"><em>${p.unit || ''}</em></label>`;
    if (p.type === 'check') return `<label class="adj-row adj-check"><input type="checkbox" data-p="${p.id}" ${v ? 'checked' : ''}><span>${p.label}</span></label>`;
    if (p.type === 'color') return `<label class="adj-row"><span>${p.label}</span><input type="color" data-p="${p.id}" value="${v}"></label>`;
    if (p.type === 'gradient') return `<div class="adj-row"><span>${p.label}</span><button type="button" class="gr-btn checker" data-g="${p.id}"><i style="background:${Gradients.css(v)}"></i></button></div>`;
    if (p.type === 'area') return `<label class="adj-row adj-area"><span>${p.label}</span><textarea data-p="${p.id}" rows="5" spellcheck="false">${v}</textarea></label>`;
    if (p.type === 'file') return `<div class="adj-row"><span>${p.label}</span><button type="button" class="btn-secondary" data-file="${p.id}">${v ? 'Cargado · cambiar…' : 'Elegir archivo…'}</button></div>`;
    return `<label class="adj-row"><span>${p.label}</span><select data-p="${p.id}">${p.options.map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  }

  // ── Editor de curvas ──────────────────────────────────────────────────────
  function buildCurves(sp, params, hist, update) {
    sp.innerHTML = `<div class="curves-top"><select class="curves-ch"><option value="rgb">RGB</option><option value="r">Rojo</option><option value="g">Verde</option><option value="b">Azul</option></select><span>Clic para añadir puntos · arrastra fuera para eliminar</span></div><canvas class="curves" width="256" height="256"></canvas>`;
    const cv = sp.querySelector('canvas'), ctx = cv.getContext('2d'), sel = sp.querySelector('select');
    let ch = 'rgb', drag = -1;
    const draw = () => {
      ctx.clearRect(0, 0, 256, 256);
      const arr = ch === 'rgb' ? hist.l : hist[ch], max = Math.max(...arr) || 1;
      ctx.fillStyle = 'rgba(236,232,225,.08)'; for (let i = 0; i < 256; i++) { const v = Math.sqrt(arr[i] / max) * 250; ctx.fillRect(i, 256 - v, 1, v); }
      ctx.strokeStyle = 'rgba(236,232,225,.12)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let k = 1; k < 4; k++) { ctx.moveTo(k * 64 + .5, 0); ctx.lineTo(k * 64 + .5, 256); ctx.moveTo(0, k * 64 + .5); ctx.lineTo(256, k * 64 + .5); }
      ctx.moveTo(0, 256); ctx.lineTo(256, 0); ctx.stroke();
      const lut = curveLUT(params.curves[ch]);
      ctx.strokeStyle = { rgb: '#ece8e1', r: '#ff6b6b', g: '#6bd36b', b: '#6ba8ff' }[ch]; ctx.lineWidth = 2; ctx.beginPath();
      for (let x = 0; x < 256; x++) x ? ctx.lineTo(x, 255 - lut[x]) : ctx.moveTo(x, 255 - lut[x]); ctx.stroke();
      params.curves[ch].forEach(([x, y]) => { ctx.fillStyle = '#0b0c10'; ctx.strokeStyle = '#ece8e1'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.rect(x - 4, 255 - y - 4, 8, 8); ctx.fill(); ctx.stroke(); });
    };
    const pos = e => { const r = cv.getBoundingClientRect(); return [clamp(Math.round((e.clientX - r.left) / r.width * 255)), clamp(Math.round(255 - (e.clientY - r.top) / r.height * 255))]; };
    cv.addEventListener('pointerdown', e => {
      const [x, y] = pos(e), pts = params.curves[ch];
      drag = pts.findIndex(p => Math.abs(p[0] - x) < 8 && Math.abs(p[1] - y) < 8);
      if (drag < 0) { pts.push([x, y]); pts.sort((a, b) => a[0] - b[0]); drag = pts.findIndex(p => p[0] === x && p[1] === y); }
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      draw(); update();
    });
    cv.addEventListener('pointermove', e => {
      if (drag < 0) return;
      const r = cv.getBoundingClientRect(), pts = params.curves[ch];
      const out = e.clientX < r.left - 20 || e.clientX > r.right + 20 || e.clientY < r.top - 20 || e.clientY > r.bottom + 20;
      if (out && pts.length > 2) { pts.splice(drag, 1); drag = -1; }
      else { const [x, y] = pos(e); const lo = drag > 0 ? pts[drag - 1][0] + 1 : 0, hi = drag < pts.length - 1 ? pts[drag + 1][0] - 1 : 255; pts[drag] = [clamp(x, lo, hi), y]; }
      draw(); update();
    });
    cv.addEventListener('pointerup', () => { drag = -1; });
    sel.addEventListener('change', () => { ch = sel.value; draw(); });
    draw();
  }

  function isOpen() { return !!dlg; }

  // ¿puede ser capa de ajuste? (solo los que trabajan píxel a píxel)
  const LAYERS = ['brightnessContrast', 'levels', 'curves', 'exposure', 'vibrance', 'hueSat', 'colorBalance', 'blackWhite', 'photoFilter', 'channelMixer', 'colorLookup', 'invert', 'posterize', 'threshold', 'gradientMap', 'selectiveColor'];

  return { open, instant, apply, repeat, fade, process, adjustPixels, defaults, isOpen, histogram, PX, CF, CATALOG, INSTANT, LAYERS, defOf,
    kit: { clamp, nc, L, hex, rgb2hsl, hsl2rgb, withCtx, convolve, blurCanvas, sampler, distort, rankFilter, levelsLUT, curveLUT, mapLUT, copyOf, R, C, S, K } };
})();
