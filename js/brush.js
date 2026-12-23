// ─── Brush Engine ──────────────────────────────────────────────────────────
// Pincel por estampado: cada trazo acumula "dabs" en un búfer (flujo) que se
// aplica sobre una copia base con la opacidad del trazo (como Photoshop).
// Respeta selección, bloqueo de transparencia y máscaras de capa.

const Brush = (() => {

  let s = null;                 // trazo en curso
  const dabCache = new Map();
  let cloneSrc = null;          // { x, y } fijado con Alt+clic
  let cloneOffset = null;       // desfase alineado

  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // ── Puntas ────────────────────────────────────────────────────────────────
  // Cada punta es un canvas con alfa; las del sistema se generan con una semilla fija.
  const rnd = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const mkTip = fn => { const c = nc(200, 200), x = c.getContext('2d'); x.fillStyle = '#000'; fn(x, rnd(7)); return c; };
  const TIPS = {
    round: ['Redondo', null], square: ['Cuadrado', x => x.fillRect(0, 0, 200, 200)], flat: ['Plano', x => x.fillRect(0, 80, 200, 40)],
    chalk: ['Tiza', (x, r) => { for (let i = 0; i < 2600; i++) { const a = r() * 6.3, d = Math.sqrt(r()) * 96; x.globalAlpha = 0.3 + r() * 0.7; x.fillRect(100 + Math.cos(a) * d, 100 + Math.sin(a) * d, 2 + r() * 5, 2 + r() * 5); } }],
    spatter: ['Salpicadura', (x, r) => { for (let i = 0; i < 90; i++) { const a = r() * 6.3, d = Math.pow(r(), 0.7) * 92, s = (1 - d / 100) * 14 * r() + 1.5; x.beginPath(); x.arc(100 + Math.cos(a) * d, 100 + Math.sin(a) * d, s, 0, 7); x.fill(); } }],
    bristle: ['Cerdas', (x, r) => { for (let i = 0; i < 46; i++) { x.globalAlpha = 0.35 + r() * 0.65; x.beginPath(); x.arc(8 + i * 4, 100 + (r() - 0.5) * 46, 1.5 + r() * 3.2, 0, 7); x.fill(); } }],
    dry: ['Pincel seco', (x, r) => { for (let i = 0; i < 700; i++) { x.globalAlpha = r() * 0.8; const y = 100 + (r() + r() - 1) * 80; x.fillRect(r() * 190, y, 4 + r() * 22, 1 + r() * 2.5); } }],
    star: ['Estrella', x => { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? 40 : 98; x.lineTo(100 + Math.cos(a) * k, 100 + Math.sin(a) * k); } x.fill(); }],
    leaf: ['Hoja', x => { x.beginPath(); x.moveTo(100, 4); x.bezierCurveTo(190, 60, 170, 150, 100, 196); x.bezierCurveTo(30, 150, 10, 60, 100, 4); x.fill(); x.globalCompositeOperation = 'destination-out'; x.fillRect(98.5, 30, 3, 150); }],
    grass: ['Hierba', x => { x.beginPath(); x.moveTo(84, 198); x.quadraticCurveTo(92, 80, 132, 4); x.quadraticCurveTo(116, 90, 112, 198); x.fill(); }],
    cloud: ['Niebla', (x, r) => { for (let i = 0; i < 40; i++) { const a = r() * 6.3, d = r() * 60, R = 14 + r() * 34, g = x.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.save(); x.translate(100 + Math.cos(a) * d, 100 + Math.sin(a) * d); x.fillStyle = g; x.fillRect(-R, -R, R * 2, R * 2); x.restore(); } }],
  };
  const tips = {}; const tipOf = id => tips[id] || (tips[id] = mkTip(TIPS[id][1]));
  function defineTip(name) {
    const b = Selection.bounds(), full = Canvas.flattenedCanvas(), r = b || { x: 0, y: 0, w: full.width, h: full.height }, n = Math.min(512, Math.max(r.w, r.h)), k = n / Math.max(r.w, r.h);
    const c = nc(n, n), x = c.getContext('2d'); if (b) { const f = full.getContext('2d'); f.globalCompositeOperation = 'destination-in'; f.drawImage(Selection.getMask(), 0, 0); }
    x.drawImage(full, r.x, r.y, r.w, r.h, (n - r.w * k) / 2, (n - r.h * k) / 2, r.w * k, r.h * k);
    const im = x.getImageData(0, 0, n, n), d = im.data; for (let i = 0; i < d.length; i += 4) { d[i + 3] = d[i + 3] * (255 - (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])) / 255; d[i] = d[i + 1] = d[i + 2] = 0; } x.putImageData(im, 0, 0);
    const id = 'u' + Object.keys(TIPS).length; TIPS[id] = [name, null]; tips[id] = c; return id;
  }

  function dab(size, hardness, color, tip = 'round') {
    const d = Math.max(1, Math.ceil(size));
    const key = `${d}|${hardness}|${color}|${tip}`;
    if (dabCache.has(key)) return dabCache.get(key);
    if (dabCache.size > 60) dabCache.clear();
    const c = nc(d + 2, d + 2), x = c.getContext('2d');
    const r = d / 2, cx = (d + 2) / 2;
    if (tip !== 'round') { x.imageSmoothingQuality = 'high'; x.drawImage(tipOf(tip), 1, 1, d, d); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, d + 2, d + 2); dabCache.set(key, c); return c; }
    if (hardness >= 0.999 || d <= 2) { x.fillStyle = color; x.beginPath(); x.arc(cx, cx, r, 0, Math.PI * 2); x.fill(); }
    else {
      const g = x.createRadialGradient(cx, cx, 0, cx, cx, r);
      const { r: R, g: G, b: B } = Utils.parseColor(color);
      g.addColorStop(0, `rgba(${R},${G},${B},1)`);
      g.addColorStop(Math.max(0.01, hardness), `rgba(${R},${G},${B},1)`);
      // caída suave (curva cuadrática aproximada)
      g.addColorStop(Math.min(0.99, hardness + (1 - hardness) * 0.5), `rgba(${R},${G},${B},0.35)`);
      g.addColorStop(1, `rgba(${R},${G},${B},0)`);
      x.fillStyle = g; x.fillRect(0, 0, d + 2, d + 2);
    }
    dabCache.set(key, c);
    return c;
  }

  const lum = hex => { const { r, g, b } = Utils.parseColor(hex); const v = Math.round(0.299 * r + 0.587 * g + 0.114 * b); return `rgb(${v},${v},${v})`; };

  // ── Inicio de trazo ───────────────────────────────────────────────────────
  // kind: paint | pencil | erase | clone | dodge | burn | sponge | blur | sharpen | smudge
  function begin(kind, x, y, o) {
    const layer = Layers.getActive();
    const isMask = Layers.getEditTarget() === 'mask';
    if (!Layers.paintable()) return false;
    const target = Layers.getEditCanvas();
    const { width: w, height: h } = target;
    const base = nc(w, h); base.getContext('2d').drawImage(target, 0, 0);
    let color = o.color;
    if (isMask) color = kind === 'erase' ? '#ffffff' : lum(o.color);
    else if (Channels.isSingle()) color = lum(o.color);
    s = {
      kind: isMask && kind === 'erase' ? 'paint' : kind, isMask, layer, target, base,
      buf: nc(w, h), size: o.size, hardness: kind === 'pencil' ? 1 : o.hardness / 100,
      opacity: o.opacity / 100, flow: (o.flow ?? 100) / 100, spacing: (o.spacing ?? 20) / 100,
      color, blend: o.blend || 'source-over', strength: (o.strength ?? 50) / 100,
      range: o.range || 'midtones', lockAlpha: layer.lockAlpha && !isMask,
      last: { x, y }, carry: null, sampleAll: o.sampleAll, mode: o.spongeMode || 'desaturate', o,
      tip: ['paint', 'pencil', 'erase', 'clone', 'history', 'pattern'].includes(kind) ? o.tip || 'round' : 'round', smooth: (o.smoothing || 0) / 100, raw: { x, y }, dir: 0, rgb: Utils.parseColor(color), limit: o.tolerance ?? 32,
    };
    if (s.kind === 'history') {
      const steps = History.getSteps(), st = steps[Math.min(Tools.historySource(), steps.length - 1)], src = st?.data.layers.find(l => l.id === layer.id);
      if (!src || src.canvas.width !== w || src.canvas.height !== h) { UI.toast('Esta capa no existía (o tenía otro tamaño) en el estado de origen. Elige otro en el panel Historia'); s = null; return false; }
      s.source = src.canvas; s.off = { x: 0, y: 0 };
    }
    if (s.kind === 'pattern') { s.source = Patterns.tile(o.pattern, w, h, 100); s.off = { x: 0, y: 0 }; }
    if (s.kind === 'spot') { s.color = '#101010'; s.opacity = 0.55; s.flow = 1; s.blend = 'source-over'; }
    if (s.kind === 'clone' || s.kind === 'heal') {
      if (!cloneSrc) { UI.toast('Alt + clic para definir el origen'); s = null; return false; }
      if (!cloneOffset || !o.aligned) cloneOffset = { x: cloneSrc.x - x, y: cloneSrc.y - y };
      s.source = o.sampleAll ? Canvas.flattenedCanvas() : base; s.off = cloneOffset;
    }
    if (['dodge', 'burn', 'sponge', 'blur', 'sharpen', 'smudge', 'mixer', 'replace', 'bgerase'].includes(s.kind)) {
      s.work = nc(w, h); s.work.getContext('2d').drawImage(target, 0, 0);
    }
    stamp(x, y, o.pressure ?? 1);
    render();
    return true;
  }

  function move(x, y, pressure = 1) {
    if (!s) return;
    if (s.smooth) { s.pending = { x, y, pressure }; const k = 1 - s.smooth * 0.92; x = s.raw.x + (x - s.raw.x) * k; y = s.raw.y + (y - s.raw.y) * k; s.raw = { x, y }; }
    advance(x, y, pressure);
  }
  function advance(x, y, pressure) {
    const dx = x - s.last.x, dy = y - s.last.y;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(1, s.size * s.spacing);
    if (dist < step) return;
    const n = Math.floor(dist / step); s.dir = Math.atan2(dy, dx);
    for (let i = 1; i <= n; i++) stamp(s.last.x + dx * i * step / dist, s.last.y + dy * i * step / dist, pressure);
    s.last = { x: s.last.x + dx * n * step / dist, y: s.last.y + dy * n * step / dist };
    render();
  }

  function line(x0, y0, x1, y1, o) {
    if (!begin(o.kind, x0, y0, o)) return;
    s.last = { x: x0, y: y0 };
    move(x1, y1, o.pressure ?? 1);
    return end();
  }

  function end() {
    if (!s) return null;
    if (s.smooth && s.pending) { s.smooth = 0; advance(s.pending.x, s.pending.y, s.pending.pressure); }
    render();
    const label = { paint: 'Pincel', pencil: 'Lápiz', erase: 'Borrador', clone: 'Tampón de clonar', dodge: 'Sobreexponer', burn: 'Subexponer', sponge: 'Esponja', blur: 'Desenfocar', sharpen: 'Enfocar', smudge: 'Dedo', mixer: 'Pincel mezclador', replace: 'Sustitución de color', bgerase: 'Borrador de fondos', history: 'Pincel de historia', pattern: 'Tampón de motivo', heal: 'Pincel corrector', spot: 'Pincel corrector puntual' }[s.kind];
    if (s.kind === 'heal' || s.kind === 'spot') {
      const t = s.target.getContext('2d'), m = nc(s.target.width, s.target.height), mc = m.getContext('2d'); mc.drawImage(s.buf, 0, 0);
      if (Selection.has()) { mc.globalCompositeOperation = 'destination-in'; mc.drawImage(Selection.getMask(), 0, 0); }
      t.save(); t.globalCompositeOperation = 'copy'; t.drawImage(s.base, 0, 0); t.restore();
      if (s.kind === 'heal') { const c = nc(m.width, m.height); c.getContext('2d').drawImage(s.source, -s.off.x, -s.off.y); Heal.seamless(s.target, c, m, s.opacity); }
      else if (!Heal.fill(s.target, m, s.sampleAll ? Canvas.flattenedCanvas() : null)) UI.toast('No hay suficiente imagen alrededor');
    }
    if (s.isMask) Layers.markEdited();
    s = null;
    Canvas.composite();
    return label;
  }
  function active() { return !!s; }

  // ── Estampar un dab ───────────────────────────────────────────────────────
  function stamp(x, y, pressure) {
    const o = s.o, { width: W, height: H } = s.target; let pts = [[x, y, 1, 0]];
    if (o.symmetry && o.symmetry !== 'none') {
      const cx = W / 2, cy = H / 2;
      if (o.symmetry === 'v' || o.symmetry === 'both') pts.push([2 * cx - x, y, -1, 0]);
      if (o.symmetry === 'h' || o.symmetry === 'both') pts.push([x, 2 * cy - y, -1, Math.PI]);
      if (o.symmetry === 'both') pts.push([2 * cx - x, 2 * cy - y, 1, Math.PI]);
      if (o.symmetry === 'radial') for (let i = 1; i < 6; i++) { const a = i * Math.PI / 3, c = Math.cos(a), n = Math.sin(a); pts.push([cx + (x - cx) * c - (y - cy) * n, cy + (x - cx) * n + (y - cy) * c, 1, a]); }
    }
    const p = pressure > 0 && pressure < 1 ? pressure : 1;
    const base = Math.max(1, s.size * (o.penSize === false ? 1 : 0.25 + p * 0.75));
    if (s.work) { pts.forEach(q => pixelOp(q[0], q[1], base)); return; }
    const b = s.buf.getContext('2d'), n = Math.max(1, o.count || 1), J = v => (v || 0) / 100;
    for (let k = 0; k < n; k++) {
      const size = Math.max(1, base * (1 - Math.random() * J(o.sizeJitter))), alpha = s.flow * (1 - Math.random() * J(o.opacityJitter)) * (o.penOpacity ? p : 1);
      const ang = (o.angle || 0) * Math.PI / 180 + (o.followDir ? s.dir : 0) + (Math.random() - 0.5) * 2 * Math.PI * J(o.angleJitter), rd = Math.max(0.02, (o.roundness ?? 100) / 100), sx = (Math.random() - 0.5) * 2 * J(o.scatter) * s.size, sy = (Math.random() - 0.5) * 2 * J(o.scatter) * s.size;
      let color = s.color;
      if (s.source || s.kind === 'erase') color = '#ffffff';
      else if (o.colorJitter && !s.isMask) { const j = J(o.colorJitter), h = Utils.rgbToHsl(s.rgb.r, s.rgb.g, s.rgb.b), q = v => Math.round(v * 8) / 8, r = Utils.hslToRgb((h.h + q(Math.random() - 0.5) * 360 * j + 360) % 360, h.s, Math.min(100, Math.max(0, h.l + q(Math.random() - 0.5) * 60 * j))); color = `rgb(${r.r},${r.g},${r.b})`; }
      const d = dab(size, s.hardness, color, s.tip); b.globalAlpha = alpha;
      for (const [px, py, flip, a] of pts) {
        if (s.tip === 'round' && rd === 1) { b.drawImage(d, px + sx * flip - d.width / 2, py + sy - d.height / 2); continue; }
        b.save(); b.translate(px + sx * flip, py + sy); b.rotate(a); b.scale(flip, 1); b.rotate(ang); b.scale(1, rd); b.drawImage(d, -d.width / 2, -d.height / 2); b.restore();
      }
    }
  }

  // recompone el canvas destino desde la base + búfer
  function render() {
    if (!s) return;
    const t = s.target.getContext('2d');
    const { width: w, height: h } = s.target;
    if (s.work) {
      t.save(); t.globalCompositeOperation = 'copy'; t.drawImage(s.work, 0, 0); t.restore();
      if (Selection.has()) Selection.clipResult(s.target, s.base);
      if (s.isMask) Layers.markEdited();
      Canvas.composite();
      return;
    }
    let src = s.buf;
    if (s.source) {
      const c = nc(w, h), cc = c.getContext('2d');
      cc.drawImage(s.source, -s.off.x, -s.off.y);
      cc.globalCompositeOperation = 'destination-in'; cc.drawImage(s.buf, 0, 0);
      src = c;
    }
    if (Selection.has()) {
      const c = nc(w, h), cc = c.getContext('2d');
      cc.drawImage(src, 0, 0); cc.globalCompositeOperation = 'destination-in'; cc.drawImage(Selection.getMask(), 0, 0);
      src = c;
    }
    t.save();
    t.globalCompositeOperation = 'copy'; t.drawImage(s.base, 0, 0);
    t.globalAlpha = s.opacity;
    if (s.kind === 'erase') t.globalCompositeOperation = 'destination-out';
    else if (s.lockAlpha) t.globalCompositeOperation = 'source-atop';
    else t.globalCompositeOperation = s.isMask ? 'source-over' : s.blend;
    t.drawImage(src, 0, 0);
    if (s.lockAlpha && s.blend !== 'source-over' && s.kind !== 'erase') {
      // modo de fusión + transparencia bloqueada: recortar al alfa original
      t.globalAlpha = 1; t.globalCompositeOperation = 'destination-in'; t.drawImage(s.base, 0, 0);
    }
    t.restore();
    if (s.isMask) Layers.markEdited();
    Canvas.composite();
  }

  // ── Herramientas de píxel (sobreexponer, subexponer, esponja, desenfocar, enfocar, dedo)
  function pixelOp(x, y, size) {
    const r = size / 2;
    const x0 = Math.max(0, Math.floor(x - r)), y0 = Math.max(0, Math.floor(y - r));
    const x1 = Math.min(s.work.width, Math.ceil(x + r)), y1 = Math.min(s.work.height, Math.ceil(y + r));
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) return;
    const ctx = s.work.getContext('2d');
    const img = ctx.getImageData(x0, y0, w, h), d = img.data;
    const src = (s.kind === 'blur' || s.kind === 'sharpen') ? new Uint8ClampedArray(d) : null;
    const hard = s.hardness, k = s.strength * s.flow;
    const smear = s.kind === 'smudge' || s.kind === 'mixer';
    if (smear && !s.carry) { s.carry = new Float32Array(d); if (s.kind === 'mixer') for (let i = 0; i < d.length; i += 4) { const c = s.rgb; s.carry[i] = c.r; s.carry[i + 1] = c.g; s.carry[i + 2] = c.b; s.carry[i + 3] = 255; } }
    let ref = null;
    if (s.kind === 'replace' || s.kind === 'bgerase') { const bx = Math.min(w - 1, Math.max(0, Math.round(x - x0))), by = Math.min(h - 1, Math.max(0, Math.round(y - y0))), i = (by * w + bx) * 4; if (!s.ref || !s.o.sampleOnce) { if (d[i + 3] > 10) s.ref = [d[i], d[i + 1], d[i + 2]]; } ref = s.ref; if (!ref) return; }

    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const dist = Math.hypot(x0 + px + 0.5 - x, y0 + py + 0.5 - y) / r;
      if (dist > 1) continue;
      const fall = dist <= hard ? 1 : 1 - (dist - hard) / (1 - hard || 1);
      const a = fall * k;
      const i = (py * w + px) * 4;
      if (s.kind === 'dodge' || s.kind === 'burn') {
        for (let c = 0; c < 3; c++) {
          const v = d[i + c] / 255;
          const L = s.range === 'shadows' ? 1 - v : s.range === 'highlights' ? v : 1 - Math.abs(v - 0.5) * 2;
          const f = a * 0.35 * (0.3 + 0.7 * L);
          d[i + c] = s.kind === 'dodge' ? d[i + c] + (255 - d[i + c]) * f : d[i + c] * (1 - f);
        }
      } else if (s.kind === 'sponge') {
        const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const f = a * 0.3 * (s.mode === 'saturate' ? -1 : 1);
        for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (g - d[i + c]) * f;
      } else if (s.kind === 'blur' || s.kind === 'sharpen') {
        for (let c = 0; c < 4; c++) {
          let sum = 0, n = 0;
          for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
            const qx = px + ox, qy = py + oy;
            if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue;
            sum += src[(qy * w + qx) * 4 + c]; n++;
          }
          const avg = sum / n, v = src[i + c];
          d[i + c] = s.kind === 'blur' ? v + (avg - v) * a : v + (v - avg) * a * 1.5;
        }
      } else if (ref) {
        const df = Math.max(Math.abs(d[i] - ref[0]), Math.abs(d[i + 1] - ref[1]), Math.abs(d[i + 2] - ref[2])), m = df <= s.limit ? 1 : df <= s.limit * 1.5 ? 1 - (df - s.limit) / (s.limit * 0.5 || 1) : 0; if (!m) continue;
        if (s.kind === 'bgerase') d[i + 3] *= 1 - m * fall;
        else { const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2], c = Blend.mix('color', l, l, l, s.rgb.r, s.rgb.g, s.rgb.b), f = m * fall; d[i] += (c[0] - d[i]) * f; d[i + 1] += (c[1] - d[i + 1]) * f; d[i + 2] += (c[2] - d[i + 2]) * f; }
      } else if (smear) {
        for (let c = 0; c < 4; c++) {
          const carried = s.carry[i + c] ?? d[i + c];
          const nv = d[i + c] + (carried - d[i + c]) * a;
          s.carry[i + c] = carried + (d[i + c] - carried) * (s.kind === 'mixer' ? (s.o.wet ?? 50) / 400 : (1 - s.strength) * 0.5);
          d[i + c] = nv;
        }
      }
    }
    if (smear && s.carry.length !== d.length) s.carry = new Float32Array(d);
    ctx.putImageData(img, x0, y0);
  }

  function setCloneSource(x, y) { cloneSrc = { x, y }; cloneOffset = null; UI.toast('Origen definido'); }
  function getCloneSource() { return cloneSrc; }
  function cloneOffsetNow() { return cloneOffset; }

  return { begin, move, end, line, active, setCloneSource, getCloneSource, cloneOffsetNow, dab, defineTip, tipList: () => Object.entries(TIPS).map(([k, v]) => [k, v[0]]), tipCanvas: id => id === 'round' ? dab(40, 0.6, '#000000') : tipOf(id) };
})();
