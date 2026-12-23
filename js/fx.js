// ─── Fusión, degradados y motivos ──────────────────────────────────────────

// Modos de fusión. Los que el navegador ya trae se usan tal cual; el resto
// (subexposición lineal, luz lineal, dividir…) se calculan píxel a píxel.
const Blend = (() => {
  const NATIVE = new Set(['source-over', 'darken', 'multiply', 'color-burn', 'lighten', 'screen', 'color-dodge', 'lighter', 'overlay', 'soft-light', 'hard-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity']);
  const burn = (b, s) => b >= 1 ? 1 : s <= 0 ? 0 : Math.max(0, 1 - (1 - b) / s);
  const dodge = (b, s) => b <= 0 ? 0 : s >= 1 ? 1 : Math.min(1, b / (1 - s));
  const hard = (b, s) => s <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
  const vivid = (b, s) => s <= 0.5 ? burn(b, 2 * s) : dodge(b, 2 * s - 1);
  // b = fondo, s = capa (0…1)
  const SEP = {
    'source-over': (b, s) => s, 'dissolve': (b, s) => s, 'pass-through': (b, s) => s,
    'darken': Math.min, 'multiply': (b, s) => b * s, 'color-burn': burn, 'linear-burn': (b, s) => Math.max(0, b + s - 1),
    'lighten': Math.max, 'screen': (b, s) => b + s - b * s, 'color-dodge': dodge, 'lighter': (b, s) => Math.min(1, b + s),
    'overlay': (b, s) => hard(s, b), 'hard-light': hard,
    'soft-light': (b, s) => { if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b); const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b); return b + (2 * s - 1) * (d - b); },
    'vivid-light': vivid, 'linear-light': (b, s) => Math.min(1, Math.max(0, b + 2 * s - 1)),
    'pin-light': (b, s) => s <= 0.5 ? Math.min(b, 2 * s) : Math.max(b, 2 * s - 1), 'hard-mix': (b, s) => vivid(b, s) < 0.5 ? 0 : 1,
    'difference': (b, s) => Math.abs(b - s), 'exclusion': (b, s) => b + s - 2 * b * s,
    'subtract': (b, s) => Math.max(0, b - s), 'divide': (b, s) => s <= 0 ? (b > 0 ? 1 : 0) : Math.min(1, b / s),
  };
  const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
  function setLum(c, l) {
    const d = l - lum(c[0], c[1], c[2]); let r = c[0] + d, g = c[1] + d, b = c[2] + d;
    const L = lum(r, g, b), n = Math.min(r, g, b), x = Math.max(r, g, b);
    if (n < 0) { const k = L / (L - n); r = L + (r - L) * k; g = L + (g - L) * k; b = L + (b - L) * k; }
    if (x > 1) { const k = (1 - L) / (x - L); r = L + (r - L) * k; g = L + (g - L) * k; b = L + (b - L) * k; }
    return [r, g, b];
  }
  const sat = c => Math.max(...c) - Math.min(...c);
  function setSat(c, s) { const n = Math.min(...c), x = Math.max(...c); return x > n ? c.map(v => (v - n) * s / (x - n)) : [0, 0, 0]; }
  const NON = {
    'hue': (b, s) => setLum(setSat(s, sat(b)), lum(...b)), 'saturation': (b, s) => setLum(setSat(b, sat(s)), lum(...b)),
    'color': (b, s) => setLum(s, lum(...b)), 'luminosity': (b, s) => setLum(b, lum(...s)),
    'darker-color': (b, s) => lum(...s) < lum(...b) ? s : b, 'lighter-color': (b, s) => lum(...s) > lum(...b) ? s : b,
  };
  // mezcla un color fuente sobre uno de fondo y devuelve [r,g,b] 0…255
  function mix(mode, br, bg, bb, sr, sg, sb) {
    const f = SEP[mode]; if (f) return [f(br / 255, sr / 255) * 255, f(bg / 255, sg / 255) * 255, f(bb / 255, sb / 255) * 255];
    const n = NON[mode]; if (!n) return [sr, sg, sb];
    return n([br / 255, bg / 255, bb / 255], [sr / 255, sg / 255, sb / 255]).map(v => v * 255);
  }
  const hash = i => { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };

  function draw(ctx, src, mode, opacity = 1) {
    if (mode === 'pass-through') mode = 'source-over';
    if (NATIVE.has(mode)) { ctx.save(); ctx.globalAlpha = opacity; ctx.globalCompositeOperation = mode; ctx.drawImage(src, 0, 0); ctx.restore(); return; }
    const w = ctx.canvas.width, h = ctx.canvas.height;
    const B = ctx.getImageData(0, 0, w, h), b = B.data, s = src.getContext('2d').getImageData(0, 0, w, h).data, sep = SEP[mode];
    for (let i = 0; i < b.length; i += 4) {
      let as = s[i + 3] / 255 * opacity; if (as <= 0) continue;
      if (mode === 'dissolve') { if (hash(i) >= as) continue; as = 1; }
      const ab = b[i + 3] / 255, ao = as + ab * (1 - as);
      const m = sep ? null : mix(mode, b[i], b[i + 1], b[i + 2], s[i], s[i + 1], s[i + 2]);
      for (let c = 0; c < 3; c++) {
        const cb = b[i + c], cs = s[i + c], f = m ? m[c] : sep(cb / 255, cs / 255) * 255;
        b[i + c] = ((1 - ab) * as * cs + as * ab * f + (1 - as) * ab * cb) / ao;
      }
      b[i + 3] = ao * 255;
    }
    ctx.putImageData(B, 0, 0);
  }
  return { draw, mix, NATIVE };
})();

// ─── Degradados (paradas múltiples con opacidad) ───────────────────────────
// Cada degradado es [[posición 0…1, '#rrggbb', opacidad 0…1], …]
const Gradients = (() => {
  const PRESETS = [
    ['Negro a blanco', [[0, '#000000', 1], [1, '#ffffff', 1]]], ['Atardecer', [[0, '#2b1055', 1], [0.45, '#d53a6d', 1], [0.75, '#ff8a3d', 1], [1, '#ffe29a', 1]]],
    ['Espectro', [[0, '#ff0000', 1], [0.17, '#ffff00', 1], [0.33, '#00ff00', 1], [0.5, '#00ffff', 1], [0.67, '#0000ff', 1], [0.83, '#ff00ff', 1], [1, '#ff0000', 1]]],
    ['Cromo', [[0, '#eef6ff', 1], [0.48, '#6f8fa8', 1], [0.5, '#2a2320', 1], [0.75, '#a98b6a', 1], [1, '#fff6e6', 1]]], ['Oro', [[0, '#5c3a08', 1], [0.35, '#d9a441', 1], [0.55, '#fff3c4', 1], [1, '#8a5a12', 1]]],
    ['Océano', [[0, '#031b34', 1], [0.5, '#0a6c8f', 1], [1, '#8ff0e0', 1]]], ['Duotono violeta', [[0, '#1b0b3a', 1], [1, '#ffb3d1', 1]]], ['Verde y naranja', [[0, '#003d38', 1], [0.5, '#9a9a78', 1], [1, '#ffb066', 1]]],
    ['Blanco a transparente', [[0, '#ffffff', 1], [1, '#ffffff', 0]]],
  ];
  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const rgba = ([, c, a]) => { const { r, g, b } = Utils.hexToRgb(c.replace('#', '')); return `rgba(${r},${g},${b},${a ?? 1})`; };
  const sorted = (stops, rev) => (rev ? stops.map(([p, c, a]) => [1 - p, c, a]) : [...stops]).sort((a, b) => a[0] - b[0]);
  // tabla de 256 colores RGBA
  function lut(stops, reverse) {
    const s = sorted(stops, reverse).map(([p, c, a]) => ({ p, a: (a ?? 1) * 255, ...Utils.hexToRgb(c.replace('#', '')) })), out = new Uint8ClampedArray(1024);
    for (let i = 0; i < 256; i++) {
      const t = i / 255; let k = 0; while (k < s.length - 2 && t > s[k + 1].p) k++;
      const A = s[k], B = s[k + 1] || A, f = Math.min(1, Math.max(0, (t - A.p) / Math.max(1e-6, B.p - A.p)));
      out[i * 4] = A.r + (B.r - A.r) * f; out[i * 4 + 1] = A.g + (B.g - A.g) * f; out[i * 4 + 2] = A.b + (B.b - A.b) * f; out[i * 4 + 3] = A.a + (B.a - A.a) * f;
    }
    return out;
  }
  function paint(gc, w, h, type, x0, y0, x, y, stops, reverse) {
    const st = sorted(stops, reverse), len = Math.hypot(x - x0, y - y0) || 1, add = g => { st.forEach(s => g.addColorStop(s[0], rgba(s))); return g; };
    if (type === 'linear') gc.fillStyle = add(gc.createLinearGradient(x0, y0, x, y));
    else if (type === 'reflected') { const g = gc.createLinearGradient(2 * x0 - x, 2 * y0 - y, x, y); [...st].reverse().forEach(s => g.addColorStop(0.5 - s[0] / 2, rgba(s))); st.forEach(s => g.addColorStop(0.5 + s[0] / 2, rgba(s))); gc.fillStyle = g; }
    else if (type === 'radial') gc.fillStyle = add(gc.createRadialGradient(x0, y0, 0, x0, y0, len));
    else if (type === 'angle') gc.fillStyle = add(gc.createConicGradient(Math.atan2(y - y0, x - x0), x0, y0));
    else {
      const img = gc.createImageData(w, h), d = img.data, L = lut(stops, reverse), a = Math.atan2(y - y0, x - x0), cs = Math.cos(a), sn = Math.sin(a);
      for (let py = 0, i = 0; py < h; py++) for (let px = 0; px < w; px++, i += 4) {
        const dx = px - x0, dy = py - y0, t = Math.min(255, (Math.abs(dx * cs + dy * sn) + Math.abs(dy * cs - dx * sn)) / len * 255 | 0) * 4;
        d[i] = L[t]; d[i + 1] = L[t + 1]; d[i + 2] = L[t + 2]; d[i + 3] = L[t + 3];
      }
      gc.putImageData(img, 0, 0); return;
    }
    gc.fillRect(0, 0, w, h);
  }
  // degradado que cubre una caja (capas de relleno y superposición)
  function render(w, h, g, box) {
    const c = nc(w, h), b = box || { x: 0, y: 0, w, h }, a = (g.angle ?? 90) * Math.PI / 180, cx = b.x + b.w / 2, cy = b.y + b.h / 2, k = (g.scale || 100) / 100;
    const half = (Math.abs(Math.cos(a)) * b.w + Math.abs(Math.sin(a)) * b.h) / 2 * k, dx = Math.cos(a) * half, dy = -Math.sin(a) * half, t = g.type || 'linear';
    if (t === 'linear') paint(c.getContext('2d'), w, h, t, cx - dx, cy - dy, cx + dx, cy + dy, g.stops, g.reverse);
    else paint(c.getContext('2d'), w, h, t, cx, cy, cx + dx, cy + dy, g.stops, g.reverse);
    return c;
  }
  const css = (stops, reverse) => `linear-gradient(90deg, ${sorted(stops, reverse).map(s => `${rgba(s)} ${Math.round(s[0] * 100)}%`).join(', ')})`;

  let custom = [];
  try { custom = JSON.parse(localStorage.getItem('cp.gradients')) || []; } catch (_) {}
  function all() { return [...PRESETS, ...custom]; }

  // editor de degradados
  function edit(stops, onChange) {
    let st = JSON.parse(JSON.stringify(stops)), cur = 0; const before = JSON.parse(JSON.stringify(stops));
    const html = `<div class="gr-presets"></div><div class="gr-bar checker"><div class="gr-fill"></div></div><div class="gr-stops"></div>
      <div class="gr-fields"><label class="adj-row"><span>Color</span><input type="color" data-g="c"></label><label class="adj-row"><span>Opacidad</span><input type="range" data-g="a" min="0" max="100"><output></output></label><label class="adj-row"><span>Posición</span><input type="range" data-g="p" min="0" max="100" step="0.5"><output></output></label></div>
      <div class="gr-acts"><button class="btn-secondary" data-g="del">Eliminar parada</button><button class="btn-secondary" data-g="save">Guardar como preajuste</button></div>`;
    const w = UI.dialog({ title: 'Editor de degradados', note: 'Clic bajo la barra para añadir una parada. Arrástrala para moverla.', html, fields: [], ok: () => onChange(st, true), onCancel: () => onChange(before, false) });
    const q = s => w.querySelector(s), rail = q('.gr-stops');
    const sync = () => {
      q('.gr-fill').style.background = css(st);
      rail.innerHTML = st.map((s, i) => `<i class="${i === cur ? 'on' : ''}" data-i="${i}" style="left:${s[0] * 100}%;background:${s[1]}"></i>`).join('');
      const s = st[cur]; q('[data-g=c]').value = s[1]; q('[data-g=a]').value = (s[2] ?? 1) * 100; q('[data-g=p]').value = s[0] * 100;
      q('[data-g=a]').nextElementSibling.textContent = Math.round((s[2] ?? 1) * 100) + ' %'; q('[data-g=p]').nextElementSibling.textContent = Math.round(s[0] * 100) + ' %';
    };
    const change = () => { sync(); onChange(JSON.parse(JSON.stringify(st)), false); };
    const presets = () => { q('.gr-presets').innerHTML = all().map(([n, s], i) => `<button data-i="${i}" title="${n.replace(/["<&]/g, '')}" class="checker"><span style="background:${css(s)}"></span></button>`).join(''); };
    q('.gr-presets').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st = JSON.parse(JSON.stringify(all()[+b.dataset.i][1])); cur = 0; change(); } });
    rail.addEventListener('pointerdown', e => {
      const r = rail.getBoundingClientRect(), pos = ev => Utils.clamp((ev.clientX - r.left) / r.width, 0, 1), hit = e.target.closest('i');
      if (hit) cur = +hit.dataset.i; else { const p = pos(e), L = lut(st), k = Math.round(p * 255) * 4; st.push([p, '#' + Utils.rgbToHex(L[k], L[k + 1], L[k + 2]), L[k + 3] / 255]); cur = st.length - 1; }
      change();
      const mv = ev => { st[cur][0] = pos(ev); change(); }, up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    q('[data-g=c]').addEventListener('input', e => { st[cur][1] = e.target.value; change(); });
    q('[data-g=a]').addEventListener('input', e => { st[cur][2] = e.target.value / 100; change(); });
    q('[data-g=p]').addEventListener('input', e => { st[cur][0] = e.target.value / 100; change(); });
    q('[data-g=del]').addEventListener('click', () => { if (st.length > 2) { st.splice(cur, 1); cur = 0; change(); } else UI.toast('Un degradado necesita al menos dos paradas'); });
    q('[data-g=save]').addEventListener('click', () => { custom.push(['Personalizado ' + (custom.length + 1), JSON.parse(JSON.stringify(st))]); try { localStorage.setItem('cp.gradients', JSON.stringify(custom)); } catch (_) {} presets(); });
    presets(); sync();
  }
  return { lut, paint, render, css, edit, all };
})();

// ─── Motivos (patrones) ────────────────────────────────────────────────────
const Patterns = (() => {
  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const mk = (n, fn, bg = '#f4f1ea', fg = '#22242c') => () => { const c = nc(n, n), x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, n, n); x.fillStyle = x.strokeStyle = fg; fn(x, n); return c; };
  const BUILT = {
    dots: ['Puntos', mk(16, (x, n) => { x.beginPath(); x.arc(n / 2, n / 2, 3.2, 0, 7); x.fill(); })],
    lines: ['Rayas', mk(12, (x, n) => { x.lineWidth = 3; x.beginPath(); for (const k of [-n, 0, n]) { x.moveTo(k - 2, n + 2); x.lineTo(k + n + 2, -2); } x.stroke(); })],
    grid: ['Cuadrícula', mk(24, (x, n) => { x.fillRect(0, 0, n, 1.5); x.fillRect(0, 0, 1.5, n); })],
    checks: ['Ajedrez', mk(24, (x, n) => { x.fillRect(0, 0, n / 2, n / 2); x.fillRect(n / 2, n / 2, n / 2, n / 2); })],
    bricks: ['Ladrillos', mk(32, (x, n) => { x.fillRect(0, 0, n, 2); x.fillRect(0, n / 2, n, 2); x.fillRect(0, 0, 2, n / 2); x.fillRect(n / 2, n / 2, 2, n / 2); }, '#b2573a', '#e9dccb')],
    weave: ['Tejido', mk(16, (x, n) => { x.fillRect(0, 2, n / 2, 4); x.fillRect(n / 2, 10, n / 2, 4); x.globalAlpha = 0.5; x.fillRect(2, n / 2, 4, n / 2); x.fillRect(10, 0, 4, n / 2); }, '#d8c7a8', '#7a5f3a')],
    waves: ['Ondas', mk(32, (x, n) => { x.lineWidth = 2; for (const y of [8, 24]) { x.beginPath(); for (let i = 0; i <= n; i++) x.lineTo(i, y + Math.sin(i / n * Math.PI * 2) * 5); x.stroke(); } }, '#e7f3f5', '#1d6f86')],
    noise: ['Grano', () => { const c = nc(128, 128), x = c.getContext('2d'), d = x.createImageData(128, 128); for (let i = 0; i < d.data.length; i += 4) { const v = 90 + Math.random() * 130; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return c; }],
  };
  const list = Object.entries(BUILT).map(([id, [name, fn]]) => ({ id, name, fn, canvas: null }));
  const get = id => { const p = list.find(q => q.id === id) || list[0]; if (!p.canvas) p.canvas = p.fn(); return p; };
  function tile(id, w, h, scale = 100) {
    const src = get(id).canvas, o = nc(w, h), c = o.getContext('2d'), p = c.createPattern(src, 'repeat');
    p.setTransform(new DOMMatrix().scale(scale / 100)); c.fillStyle = p; c.fillRect(0, 0, w, h); return o;
  }
  function add(name, canvas, id = 'u' + Date.now() + Math.round(Math.random() * 1e4)) { if (!list.some(p => p.id === id)) list.push({ id, name, canvas, custom: true }); return id; }
  function define() {
    const b = Selection.bounds(), full = Canvas.flattenedCanvas(), r = b || { x: 0, y: 0, w: full.width, h: full.height };
    const c = nc(Math.min(1024, r.w), Math.min(1024, r.h)); c.getContext('2d').drawImage(full, -r.x, -r.y);
    UI.dialog({ title: 'Definir motivo', fields: [{ id: 'n', label: 'Nombre', type: 'text', value: 'Motivo ' + (list.length + 1) }], ok: v => { Tools.opts.pattern = add(v.n || 'Motivo', c); UI.toast('Motivo definido'); UI.renderOptions(); } });
  }
  const options = () => list.map(p => [p.id, p.name]);
  function exportUsed(layers) {
    const ids = new Set(); layers.forEach(l => { if (l.gen?.type === 'pattern') ids.add(l.gen.id); if (l.styles.pattern.on) ids.add(l.styles.pattern.id); });
    return list.filter(p => p.custom && ids.has(p.id)).map(p => ({ id: p.id, name: p.name, data: p.canvas.toDataURL() }));
  }
  async function importList(arr) { for (const p of arr || []) { const i = new Image(); await new Promise(r => { i.onload = i.onerror = r; i.src = p.data; }); if (i.naturalWidth) { const c = nc(i.naturalWidth, i.naturalHeight); c.getContext('2d').drawImage(i, 0, 0); add(p.name, c, p.id); } } }
  return { get, tile, add, define, options, exportUsed, importList };
})();
