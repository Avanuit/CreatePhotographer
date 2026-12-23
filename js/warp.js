// ─── Deformaciones ─────────────────────────────────────────────────────────
// Perspectiva (homografía), malla (deformar / posición libre), deformación de
// texto, Licuar y escala según contenido. Todo con muestreo bilineal en alfa
// premultiplicado para no dejar bordes oscuros.

const Warp = (() => {
  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  function alphaBounds(c) {
    const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (d[i] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  // muestreo bilineal con transparencia fuera de la imagen (x, y en centros de píxel)
  function sampler(canvas) {
    const w = canvas.width, h = canvas.height, s = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    return (x, y, d, o) => {
      const x0 = Math.floor(x), y0 = Math.floor(y); if (x0 < -1 || y0 < -1 || x0 >= w || y0 >= h) return;
      const fx = x - x0, fy = y - y0; let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < 4; k++) {
        const px = x0 + (k & 1), py = y0 + (k >> 1); if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const i = (py * w + px) * 4, t = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy) * s[i + 3];
        r += s[i] * t; g += s[i + 1] * t; b += s[i + 2] * t; a += t;
      }
      if (a > 0) { d[o] = r / a; d[o + 1] = g / a; d[o + 2] = b / a; d[o + 3] = a; }
    };
  }
  // reduce la fuente a la mitad las veces que haga falta para no crear dientes
  function prescale(src, target) {
    let c = src;
    while (c.width > target * 2.2 && c.width > 4 && c.height > 4) { const n = nc(c.width / 2, c.height / 2), x = n.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, n.width, n.height); c = n; }
    return c;
  }

  // ── Homografía: cuadrado unidad → cuadrilátero (TL, TR, BR, BL) ───────────
  function quadMatrix(q) {
    const [p0, p1, p2, p3] = q, sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
    const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
    return [p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x, p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y, g, h, 1];
  }
  const applyH = (m, u, v) => { const w = m[6] * u + m[7] * v + m[8]; return { x: (m[0] * u + m[1] * v + m[2]) / w, y: (m[3] * u + m[4] * v + m[5]) / w }; };
  function invert3(m) {
    const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C || 1e-12;
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / det);
  }

  // ── Dibujar una fuente sobre una retícula (nx × ny celdas) ────────────────
  // pts va por filas: (nx+1)·(ny+1) puntos en coordenadas del documento
  function drawLattice(ctx, src, { nx, ny, pts }) {
    const W = ctx.canvas.width, H = ctx.canvas.height, last = pts.length - 1;
    const tl = pts[0], tr = pts[nx], bl = pts[last - nx], br = pts[last];
    if (nx === 1 && ny === 1) {
      const flat = Math.hypot(tl.x + br.x - tr.x - bl.x, tl.y + br.y - tr.y - bl.y) < 0.01;
      if (flat) {
        ctx.save(); ctx.imageSmoothingQuality = 'high';
        ctx.transform((tr.x - tl.x) / src.width, (tr.y - tl.y) / src.width, (bl.x - tl.x) / src.height, (bl.y - tl.y) / src.height, tl.x, tl.y);
        ctx.drawImage(src, 0, 0); ctx.restore(); return;
      }
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(p => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
    x0 = clamp(Math.floor(x0), 0, W); y0 = clamp(Math.floor(y0), 0, H); x1 = clamp(Math.ceil(x1), 0, W); y1 = clamp(Math.ceil(y1), 0, H);
    const w = x1 - x0, h = y1 - y0; if (w < 1 || h < 1) return;
    const s = prescale(src, Math.max(Math.hypot(tr.x - tl.x, tr.y - tl.y), Math.hypot(br.x - bl.x, br.y - bl.y), w / 2)), get = sampler(s), sw = s.width, sh = s.height;
    const out = new ImageData(w, h), d = out.data;
    if (nx === 1 && ny === 1) {
      const m = invert3(quadMatrix([tl, tr, br, bl]));
      for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
        const px = x + x0 + 0.5, py = y + y0 + 0.5, k = m[6] * px + m[7] * py + m[8]; if (Math.abs(k) < 1e-9) continue;
        const u = (m[0] * px + m[1] * py + m[2]) / k, v = (m[3] * px + m[4] * py + m[5]) / k;
        if (u < 0 || v < 0 || u > 1 || v > 1) continue; get(u * sw - 0.5, v * sh - 0.5, d, o);
      }
    } else {
      const tri = (a, b, c, ua, va, ub, vb, uc, vc) => {
        const den = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y); if (Math.abs(den) < 1e-9) return;
        const X0 = Math.max(x0, Math.floor(Math.min(a.x, b.x, c.x))), X1 = Math.min(x1, Math.ceil(Math.max(a.x, b.x, c.x))), Y0 = Math.max(y0, Math.floor(Math.min(a.y, b.y, c.y))), Y1 = Math.min(y1, Math.ceil(Math.max(a.y, b.y, c.y)));
        for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
          const px = x + 0.5, py = y + 0.5, l1 = ((b.y - c.y) * (px - c.x) + (c.x - b.x) * (py - c.y)) / den, l2 = ((c.y - a.y) * (px - c.x) + (a.x - c.x) * (py - c.y)) / den, l3 = 1 - l1 - l2;
          if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
          const o = ((y - y0) * w + x - x0) * 4; d[o + 3] = 0;
          get((l1 * ua + l2 * ub + l3 * uc) * sw - 0.5, (l1 * va + l2 * vb + l3 * vc) * sh - 0.5, d, o);
        }
      };
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * (nx + 1) + i, a = pts[k], b = pts[k + 1], c = pts[k + nx + 1], e = pts[k + nx + 2], u0 = i / nx, u1 = (i + 1) / nx, v0 = j / ny, v1 = (j + 1) / ny;
        tri(a, b, c, u0, v0, u1, v0, u0, v1); tri(b, e, c, u1, v0, u1, v1, u0, v1);
      }
    }
    const t = nc(w, h); t.getContext('2d').putImageData(out, 0, 0); ctx.drawImage(t, x0, y0);
  }

  // ── Transformación interactiva → función punto a punto ────────────────────
  // t = { box, mode: affine | quad | warp | puppet, … }
  const B = t => { const i = 1 - t; return [i * i * i, 3 * i * i * t, 3 * i * t * t, t * t * t]; };
  function mapper(t) {
    const b = t.box;
    if (t.mode === 'quad') { const m = quadMatrix(t.q); return (x, y) => applyH(m, (x - b.x) / b.w, (y - b.y) / b.h); }
    if (t.mode === 'warp') return (x, y) => {
      const U = B((x - b.x) / b.w), V = B((y - b.y) / b.h); let X = 0, Y = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = U[i] * V[j], p = t.p[j * 4 + i]; X += p.x * k; Y += p.y * k; }
      return { x: X, y: Y };
    };
    if (t.mode === 'puppet') return (x, y) => {
      // mínimos cuadrados móviles, variante rígida
      const P = t.pins; if (!P.length) return { x, y };
      let W = 0, px = 0, py = 0, qx = 0, qy = 0; const w = [];
      for (const p of P) { const dd = (p.x0 - x) ** 2 + (p.y0 - y) ** 2; if (dd < 1e-6) return { x: p.x, y: p.y }; const k = 1 / (dd * Math.sqrt(dd)); w.push(k); W += k; px += k * p.x0; py += k * p.y0; qx += k * p.x; qy += k * p.y; }
      px /= W; py /= W; qx /= W; qy /= W; let a = 0, c = 0;
      P.forEach((p, i) => { const ux = p.x0 - px, uy = p.y0 - py, vx = p.x - qx, vy = p.y - qy; a += w[i] * (ux * vx + uy * vy); c += w[i] * (ux * vy - uy * vx); });
      const an = Math.atan2(c, a), cs = Math.cos(an), sn = Math.sin(an), dx = x - px, dy = y - py;
      return { x: dx * cs - dy * sn + qx, y: dx * sn + dy * cs + qy };
    };
    const c = Math.cos(t.angle), s = Math.sin(t.angle), mx = b.x + b.w / 2, my = b.y + b.h / 2;
    return (x, y) => { const dx = (x - mx) * t.sx, dy = (y - my) * t.sy; return { x: t.cx + dx * c - dy * s, y: t.cy + dx * s + dy * c }; };
  }
  // retícula de destino para dibujar la caja t.box con la transformación t
  function lattice(t) {
    const n = t.mode === 'warp' || t.mode === 'puppet' ? 20 : 1, f = mapper(t), b = t.box, pts = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pts.push(f(b.x + b.w * i / n, b.y + b.h * j / n));
    return { nx: n, ny: n, pts };
  }
  // endereza el cuadrilátero q a un rectángulo w × h
  function unwarp(canvas, q, w, h) { const m = quadMatrix(q), get = sampler(canvas), c = nc(w, h), im = new ImageData(w, h); for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) { const p = applyH(m, (x + 0.5) / w, (y + 0.5) / h); get(p.x - 0.5, p.y - 0.5, im.data, o); } c.getContext('2d').putImageData(im, 0, 0); return c; }
  function unmapper(q, w, h) { const m = invert3(quadMatrix(q)); return (x, y) => { const p = applyH(m, x, y); return { x: p.x * w, y: p.y * h }; }; }
  // aplica fn a la retícula de un objeto inteligente (la subdivide si hace falta)
  function mapSmart(smart, t) {
    const f = mapper(t), bend = t.mode === 'warp' || t.mode === 'puppet';
    let { nx, ny, pts } = smart;
    if (bend && nx === 1) {
      const n = 20, m = quadMatrix([pts[0], pts[1], pts[3], pts[2]]), out = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) out.push(applyH(m, i / n, j / n));
      nx = ny = n; pts = out;
    }
    return { src: smart.src, nx, ny, pts: pts.map(p => f(p.x, p.y)) };
  }

  // ── Deformar texto ────────────────────────────────────────────────────────
  const TEXT_STYLES = [['none', 'Ninguna'], ['arc', 'Arco'], ['arch', 'Arco superior'], ['bulge', 'Protuberancia'], ['flag', 'Bandera'], ['wave', 'Onda'], ['fish', 'Pez'], ['rise', 'Alza'], ['lens', 'Inflar'], ['twist', 'Torsión']];
  function textWarp(src, style, bend) {
    const W = src.width, H = src.height, get = sampler(src); let dx = 0, dy = 0, w = W, h = H, inv;
    const PI = Math.PI;
    if (style === 'arc') {
      const b = Math.abs(bend), th = Math.max(0.02, b * PI * 1.1), R = W / th, ro = R + H / 2, ri = R - H / 2, ha = th / 2, sg = Math.sign(bend);
      const half = ha >= PI / 2 ? ro : ro * Math.sin(ha), bottom = -Math.min(ri * Math.cos(ha), ro * Math.cos(ha));
      w = Math.ceil(half * 2) + 2; h = Math.ceil(bottom + ro) + 2; dx = (w - W) / 2; dy = sg > 0 ? ro - R - H / 2 + 0 : h - (ro - R) - H / 2;
      inv = (x, y) => { const X = x - w / 2, Y = (sg > 0 ? y : h - y) - ro, r = Math.hypot(X, Y), a = Math.atan2(X, -Y), v = ro - r; return [W / 2 + a * R, sg > 0 ? v : H - v]; };
    } else if (style === 'bulge' || style === 'fish' || style === 'lens' || style === 'twist') {
      const g = Math.abs(bend), px = style === 'lens' || style === 'twist' ? W * g * 0.25 : 0, py = H * g * 0.5 + (style === 'twist' ? W * g * 0.25 : 0);
      w = Math.ceil(W + px * 2); h = Math.ceil(H + py * 2); dx = px; dy = py;
      inv = (x, y) => {
        const X = x - dx, Y = y - dy, u = X / W, m = H / 2;
        if (style === 'bulge') return [X, m + (Y - m) / Math.max(0.05, 1 + bend * Math.sin(PI * u))];
        if (style === 'fish') return [X, m + (Y - m) / Math.max(0.05, 1 + bend * 0.8 * Math.sin(2 * PI * u))];
        const ex = (X - W / 2) / (W / 2), ey = (Y - m) / (H / 2), r = Math.min(1, Math.hypot(ex, ey));
        if (style === 'lens') { const k = 1 - bend * 0.45 * (1 - r * r); return [W / 2 + (X - W / 2) * k, m + (Y - m) * k]; }
        const a = bend * 1.6 * (1 - Math.min(1, Math.abs(ex))) , c = Math.cos(a), s = Math.sin(a); return [W / 2 + (X - W / 2) * c - (Y - m) * s, m + (X - W / 2) * s + (Y - m) * c];
      };
    } else {
      const A = bend * (style === 'arch' ? Math.min(W * 0.25, H * 1.6) : style === 'rise' ? H * 0.9 : H * 0.5), p = Math.abs(A) + 1; h = Math.ceil(H + p * 2); dy = p;
      inv = (x, y) => {
        const u = x / W, v = (y - dy) / H;
        const s = style === 'arch' ? A * Math.sin(PI * u) - A / 2 : style === 'flag' ? A * Math.sin(2 * PI * u) : style === 'wave' ? A * Math.sin(2 * PI * u + v * PI) : A * (u * u * (3 - 2 * u) - 0.5) * 2;
        return [x, y - dy + s];
      };
    }
    const c = nc(w, h), x = c.getContext('2d'), out = x.createImageData(c.width, c.height);
    for (let j = 0, o = 0; j < c.height; j++) for (let i = 0; i < c.width; i++, o += 4) { const [sx, sy] = inv(i + 0.5, j + 0.5); get(sx - 0.5, sy - 0.5, out.data, o); }
    x.putImageData(out, 0, 0); return { canvas: c, dx, dy };
  }

  // ── Licuar ────────────────────────────────────────────────────────────────
  function liquify() {
    if (Layers.getEditTarget() === 'mask' || !Layers.paintable()) { if (Layers.getEditTarget() === 'mask') UI.toast('Licuar trabaja sobre la imagen de la capa, no sobre la máscara'); return; }
    const target = Layers.getActive().canvas, W = target.width, H = target.height, sd = target.getContext('2d').getImageData(0, 0, W, H), get = sampler(target);
    const dx = new Float32Array(W * H), dy = new Float32Array(W * H), fz = new Float32Array(W * H);
    const o = { tool: 'push', size: Math.round(Math.min(W, H) / 5), density: 50, pressure: 60 };
    const T = [['push', 'Deformar hacia delante'], ['recon', 'Reconstruir'], ['smooth', 'Suavizar'], ['cw', 'Molinete horario'], ['ccw', 'Molinete antihorario'], ['pucker', 'Desinflar'], ['bloat', 'Inflar'], ['left', 'Empujar a la izquierda'], ['freeze', 'Congelar máscara'], ['thaw', 'Descongelar máscara']];
    const wrap = document.createElement('div'); wrap.className = 'modal lq';
    wrap.innerHTML = `<div class="lq-box"><div class="lq-tools">${T.map(([k, t]) => `<button data-k="${k}" class="${k === o.tool ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="lq-stage checker"><canvas width="${W}" height="${H}"></canvas><i class="lq-cur"></i></div>
      <div class="lq-side"><h2>Licuar</h2>${[['size', 'Tamaño', 5, Math.max(100, Math.min(W, H))], ['density', 'Densidad', 1, 100], ['pressure', 'Presión', 1, 100]].map(([k, l, a, b]) => `<label>${l} <output>${o[k]}</output><input type="range" data-o="${k}" min="${a}" max="${b}" value="${o[k]}"></label>`).join('')}
      <button class="btn-secondary" data-a="reset">Restaurar todo</button><span class="lq-grow"></span><button class="btn-secondary" data-a="cancel">Cancelar</button><button class="btn-primary" data-a="ok">OK</button></div></div>`;
    document.body.appendChild(wrap);
    const cv = wrap.querySelector('canvas'), c = cv.getContext('2d'), cur = wrap.querySelector('.lq-cur'); c.putImageData(sd, 0, 0);
    const render = (x0, y0, x1, y1, clean) => {
      x0 = clamp(Math.floor(x0), 0, W); y0 = clamp(Math.floor(y0), 0, H); x1 = clamp(Math.ceil(x1), 0, W); y1 = clamp(Math.ceil(y1), 0, H); if (x1 <= x0 || y1 <= y0) return;
      const im = new ImageData(x1 - x0, y1 - y0), d = im.data;
      for (let y = y0, k = 0; y < y1; y++) for (let x = x0; x < x1; x++, k += 4) {
        const i = y * W + x; get(x + dx[i], y + dy[i], d, k);
        if (!clean && fz[i] > 0) { const f = fz[i] * 0.45; d[k] += (255 - d[k]) * f; d[k + 1] *= 1 - f; d[k + 2] *= 1 - f; d[k + 3] = Math.max(d[k + 3], f * 255); }
      }
      c.putImageData(im, x0, y0);
    };
    const field = (F, x, y) => { x = clamp(x, 0, W - 1.001); y = clamp(y, 0, H - 1.001); const a = x | 0, b = y | 0, fx = x - a, fy = y - b, i = b * W + a, r = a < W - 1 ? 1 : 0, u = b < H - 1 ? W : 0; return (F[i] * (1 - fx) + F[i + r] * fx) * (1 - fy) + (F[i + u] * (1 - fx) + F[i + u + r] * fx) * fy; };
    function dab(cx, cy, mx, my) {
      const R = o.size / 2, x0 = Math.max(0, Math.floor(cx - R)), y0 = Math.max(0, Math.floor(cy - R)), x1 = Math.min(W, Math.ceil(cx + R)), y1 = Math.min(H, Math.ceil(cy + R)), w = x1 - x0, h = y1 - y0; if (w < 1 || h < 1) return;
      const nx = new Float32Array(w * h), ny = new Float32Array(w * h), pr = o.pressure / 100, pw = 0.4 + (100 - o.density) / 25, k = o.tool;
      for (let y = y0, n = 0; y < y1; y++) for (let x = x0; x < x1; x++, n++) {
        const i = y * W + x, ex = x - cx, ey = y - cy, r = Math.hypot(ex, ey) / R; nx[n] = dx[i]; ny[n] = dy[i]; if (r >= 1) continue;
        const f = Math.pow(1 - r * r, pw) * pr;
        if (k === 'freeze') { fz[i] = Math.min(1, fz[i] + f); continue; } if (k === 'thaw') { fz[i] = Math.max(0, fz[i] - f); continue; }
        const g = f * (1 - fz[i]); if (!g) continue;
        if (k === 'recon') { nx[n] *= 1 - g * 0.4; ny[n] *= 1 - g * 0.4; continue; }
        if (k === 'smooth') { nx[n] += ((field(dx, x - 2, y) + field(dx, x + 2, y) + field(dx, x, y - 2) + field(dx, x, y + 2)) / 4 - nx[n]) * g; ny[n] += ((field(dy, x - 2, y) + field(dy, x + 2, y) + field(dy, x, y - 2) + field(dy, x, y + 2)) / 4 - ny[n]) * g; continue; }
        let ox = 0, oy = 0;
        if (k === 'push') { ox = -mx * g; oy = -my * g; } else if (k === 'left') { ox = -my * g; oy = mx * g; }
        else if (k === 'pucker') { ox = ex * g * 0.06; oy = ey * g * 0.06; } else if (k === 'bloat') { ox = -ex * g * 0.06; oy = -ey * g * 0.06; }
        else { const a = (k === 'cw' ? -1 : 1) * g * 0.08, ca = Math.cos(a), sa = Math.sin(a); ox = ex * ca - ey * sa - ex; oy = ex * sa + ey * ca - ey; }
        nx[n] = field(dx, x + ox, y + oy) + ox; ny[n] = field(dy, x + ox, y + oy) + oy;
      }
      for (let y = y0, n = 0; y < y1; y++) for (let x = x0; x < x1; x++, n++) { const i = y * W + x; dx[i] = nx[n]; dy[i] = ny[n]; }
      render(x0, y0, x1, y1);
    }
    const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height, k: r.width / W }; };
    let last = null, timer = 0; const hold = ['cw', 'ccw', 'pucker', 'bloat'];
    const stage = wrap.querySelector('.lq-stage');
    const showCur = e => { const r = stage.getBoundingClientRect(), k = pos(e).k; cur.style.cssText = `left:${e.clientX - r.left}px;top:${e.clientY - r.top}px;width:${o.size * k}px;height:${o.size * k}px`; };
    stage.addEventListener('pointerdown', e => { last = pos(e); try { stage.setPointerCapture(e.pointerId); } catch (_) {} if (o.tool !== 'push' && o.tool !== 'left') dab(last.x, last.y, 0, 0); if (hold.includes(o.tool)) timer = setInterval(() => last && dab(last.x, last.y, 0, 0), 33); });
    stage.addEventListener('pointermove', e => {
      showCur(e); if (!last) return; const p = pos(e), d = Math.hypot(p.x - last.x, p.y - last.y), st = Math.max(1, o.size / 12), n = Math.ceil(d / st);
      for (let i = 1; i <= n; i++) { const mx = (p.x - last.x) / n, my = (p.y - last.y) / n; dab(last.x + mx * i, last.y + my * i, mx, my); } last = p;
    });
    const up = () => { last = null; clearInterval(timer); }; stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
    wrap.querySelector('.lq-tools').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; o.tool = b.dataset.k; wrap.querySelectorAll('.lq-tools button').forEach(x => x.classList.toggle('on', x === b)); });
    wrap.querySelectorAll('[data-o]').forEach(r => r.addEventListener('input', () => { o[r.dataset.o] = +r.value; r.previousElementSibling.textContent = r.value; }));
    const close = ok => {
      clearInterval(timer); document.removeEventListener('keydown', key, true);
      if (ok) { render(0, 0, W, H, true); const before = nc(W, H); before.getContext('2d').drawImage(target, 0, 0); const t = target.getContext('2d'); t.save(); t.globalCompositeOperation = 'copy'; t.drawImage(cv, 0, 0); t.restore(); Selection.clipResult(target, before); Canvas.composite(); Layers.commit('Licuar'); }
      wrap.remove();
    };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(false); } else if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); close(true); } else if (e.key === '[' || e.key === ']') { const r = wrap.querySelector('[data-o=size]'); r.value = +r.value * (e.key === ']' ? 1.15 : 0.87); r.dispatchEvent(new Event('input')); } };
    document.addEventListener('keydown', key, true);
    wrap.querySelector('[data-a=ok]').addEventListener('click', () => close(true)); wrap.querySelector('[data-a=cancel]').addEventListener('click', () => close(false));
    wrap.querySelector('[data-a=reset]').addEventListener('click', () => { dx.fill(0); dy.fill(0); fz.fill(0); render(0, 0, W, H); });
  }

  // ── Escala según contenido (tallado de costuras) ──────────────────────────
  function carve(d, w, h, nw, guard) {
    const buf = new Uint32Array(d.buffer.slice(0)), k = Math.abs(nw - w);
    let W = w; const cur = new Int32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cur[y * w + x] = x;
    const lumA = new Float32Array(w * h); for (let i = 0; i < w * h; i++) lumA[i] = d[i * 4 + 3] ? 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2] + 30 : 0;
    const M = new Float32Array(w * h), gone = new Uint8Array(w * h);
    for (let s = 0; s < k; s++) {
      for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
        const i = y * w + x, L = (a, b) => lumA[b * w + cur[b * w + a]];
        const e = Math.abs(L(Math.min(W - 1, x + 1), y) - L(Math.max(0, x - 1), y)) + Math.abs(L(x, Math.min(h - 1, y + 1)) - L(x, Math.max(0, y - 1))) + (guard ? guard[y * w + cur[i]] * 1000 : 0);
        if (!y) { M[i] = e; continue; }
        let m = M[i - w]; if (x && M[i - w - 1] < m) m = M[i - w - 1]; if (x < W - 1 && M[i - w + 1] < m) m = M[i - w + 1]; M[i] = e + m;
      }
      let x = 0; for (let q = 1; q < W; q++) if (M[(h - 1) * w + q] < M[(h - 1) * w + x]) x = q;
      for (let y = h - 1; y >= 0; y--) {
        if (y < h - 1) { let b = x; if (x && M[y * w + x - 1] < M[y * w + b]) b = x - 1; if (x < W - 1 && M[y * w + x + 1] < M[y * w + b]) b = x + 1; x = b; }
        const r = y * w; gone[r + cur[r + x]] = 1; cur.copyWithin(r + x, r + x + 1, r + W);
      }
      W--;
    }
    const out = new Uint32Array(nw * h);
    for (let y = 0; y < h; y++) { let o = y * nw; for (let x = 0; x < w; x++) { const i = y * w + x; if (nw < w) { if (!gone[i]) out[o++] = buf[i]; } else { out[o++] = buf[i]; if (gone[i]) out[o++] = buf[i]; } } }
    return new Uint8ClampedArray(out.buffer);
  }
  function contentScale(canvas, nw, nh, guardCanvas) {
    let { width: w, height: h } = canvas, d = canvas.getContext('2d').getImageData(0, 0, w, h).data, g = null;
    if (guardCanvas) { const a = guardCanvas.getContext('2d').getImageData(0, 0, w, h).data; g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = a[i * 4 + 3] / 255; }
    const steps = (from, to) => { const r = []; while (from !== to) { from = to > from ? Math.min(to, Math.floor(from * 1.4) + 1) : to; r.push(from); } return r; };
    for (const t of steps(w, nw)) { d = carve(d, w, h, t, g); w = t; g = null; }
    if (nh !== h) {
      const tr = (s, W, H) => { const a = new Uint32Array(s.buffer.slice(0)), o = new Uint32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[x * H + y] = a[y * W + x]; return new Uint8ClampedArray(o.buffer); };
      let t = tr(d, w, h); for (const q of steps(h, nh)) { t = carve(t, h, w, q, null); h = q; } d = tr(t, h, w);
    }
    const o = nc(w, h); o.getContext('2d').putImageData(new ImageData(d, w, h), 0, 0); return o;
  }

  return { alphaBounds, sampler, drawLattice, mapper, lattice, mapSmart, unwarp, unmapper, textWarp, TEXT_STYLES, liquify, contentScale };
})();
