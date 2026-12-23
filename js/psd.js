// ─── PSD / PSB ─────────────────────────────────────────────────────────────
// Lector y escritor del formato de Photoshop: capas, grupos, máscaras, modos de
// fusión, capas de ajuste, estilos, color sólido, texto, guías y canales alfa.

const PSD = (() => {
  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
  const BLEND = { 'norm': 'source-over', 'diss': 'dissolve', 'dark': 'darken', 'mul ': 'multiply', 'idiv': 'color-burn', 'lbrn': 'linear-burn', 'dkCl': 'darker-color', 'lite': 'lighten', 'scrn': 'screen', 'div ': 'color-dodge', 'lddg': 'lighter', 'lgCl': 'lighter-color', 'over': 'overlay', 'sLit': 'soft-light', 'hLit': 'hard-light', 'vLit': 'vivid-light', 'lLit': 'linear-light', 'pLit': 'pin-light', 'hMix': 'hard-mix', 'diff': 'difference', 'smud': 'exclusion', 'fsub': 'subtract', 'fdiv': 'divide', 'hue ': 'hue', 'sat ': 'saturation', 'colr': 'color', 'lum ': 'luminosity', 'pass': 'pass-through' };
  const KEY = Object.fromEntries(Object.entries(BLEND).map(([a, b]) => [b, a]));
  const RANGES = ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas'], SELC = [...RANGES, 'whites', 'neutrals', 'blacks'];

  // ── Lectura ───────────────────────────────────────────────────────────────
  class Reader {
    constructor(buf, at = 0, end = buf.byteLength) { this.v = new DataView(buf); this.b = new Uint8Array(buf); this.p = at; this.end = end; }
    u8() { return this.v.getUint8(this.p++); } u16() { this.p += 2; return this.v.getUint16(this.p - 2); } i16() { this.p += 2; return this.v.getInt16(this.p - 2); }
    u32() { this.p += 4; return this.v.getUint32(this.p - 4); } i32() { this.p += 4; return this.v.getInt32(this.p - 4); }
    f32() { this.p += 4; return this.v.getFloat32(this.p - 4); } f64() { this.p += 8; return this.v.getFloat64(this.p - 8); }
    skip() { const n = this.u32(); this.p += n; }
    u64() { const h = this.u32(); return h * 4294967296 + this.u32(); }
    str(n) { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(this.b[this.p + i]); this.p += n; return s; }
    uni() { const n = this.u32(); let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(this.u16()); return s.replace(/\0+$/, ''); }
    bytes(n) { const a = this.b.subarray(this.p, this.p + n); this.p += n; return a; }
  }
  // descriptores (estructura de acciones de Photoshop)
  function descriptor(r) {
    const id = () => { const n = r.u32(); return r.str(n || 4); }, o = {}; r.uni(); const cls = id(); let n = r.u32();
    const val = t => {
      switch (t) {
        case 'Objc': case 'GlbO': return descriptor(r);
        case 'VlLs': return Array.from({ length: r.u32() }, () => val(r.str(4)));
        case 'doub': return r.f64(); case 'UntF': r.str(4); return r.f64(); case 'UnFl': { r.str(4); return Array.from({ length: r.u32() }, () => r.f64()); }
        case 'TEXT': return r.uni(); case 'enum': { id(); return id(); } case 'long': return r.i32(); case 'comp': return r.u64(); case 'bool': return !!r.u8();
        case 'type': case 'GlbC': r.uni(); return id(); case 'alis': case 'tdta': case 'Pth ': return r.bytes(r.u32()).slice();
        case 'obj ': throw new Error('referencia'); default: throw new Error('tipo ' + t);
      }
    };
    while (n--) { const k = id(); o[k] = val(r.str(4)); } o._ = cls; return o;
  }
  const colorOf = c => { if (!c) return '#000000'; if ('Rd  ' in c) return '#' + Utils.rgbToHex(c['Rd  '], c['Grn '], c['Bl  ']); if ('Gry ' in c) { const v = 255 - c['Gry '] * 2.55; return '#' + Utils.rgbToHex(v, v, v); } if ('Cyn ' in c) { const k = 1 - c['Blck'] / 100, q = v => 255 * (1 - v / 100) * k; return '#' + Utils.rgbToHex(q(c['Cyn ']), q(c['Mgnt']), q(c['Ylw '])); } if ('Strt' in c) { const h = c['H   '], s = c.Strt / 100, b = c.Brgh / 100, l = b * (1 - s / 2); const z = Utils.hslToRgb(h, l && l < 1 ? (b - l) / Math.min(l, 1 - l) * 100 : 0, l * 100); return '#' + Utils.rgbToHex(z.r, z.g, z.b); } return '#000000'; };
  function gradientOf(g) {
    const C = g?.Clrs, T = g?.Trns; if (!C) return null; const al = p => { if (!T?.length) return 1; const s = [...T].sort((a, b) => a.Lctn - b.Lctn); let i = 0; while (i < s.length - 2 && p > s[i + 1].Lctn) i++; const a = s[i], b = s[i + 1] || a, f = b.Lctn > a.Lctn ? Math.min(1, Math.max(0, (p - a.Lctn) / (b.Lctn - a.Lctn))) : 0; return (a.Opct + (b.Opct - a.Opct) * f) / 100; };
    const at = new Map(C.map(c => [c.Lctn, colorOf(c['Clr '])])); (T || []).forEach(t => { if (!at.has(t.Lctn)) at.set(t.Lctn, null); });
    const cs = [...C].sort((a, b) => a.Lctn - b.Lctn), col = p => { let i = 0; while (i < cs.length - 2 && p > cs[i + 1].Lctn) i++; const a = cs[i], b = cs[i + 1] || a, f = b.Lctn > a.Lctn ? Math.min(1, Math.max(0, (p - a.Lctn) / (b.Lctn - a.Lctn))) : 0, A = Utils.hexToRgb(colorOf(a['Clr ']).slice(1)), B = Utils.hexToRgb(colorOf(b['Clr ']).slice(1)); return '#' + Utils.rgbToHex(A.r + (B.r - A.r) * f, A.g + (B.g - A.g) * f, A.b + (B.b - A.b) * f); };
    return [...at].sort((a, b) => a[0] - b[0]).map(([p, c]) => [p / 4096, c || col(p), al(p)]);
  }
  const GT = { 'Lnr ': 'linear', 'Rdl ': 'radial', 'Angl': 'angle', 'Rflc': 'reflected', 'Dmnd': 'diamond' };
  function effects(d) {
    const s = Layers.DEFAULT_STYLES(), on = e => e && e.enab !== false, A = e => Math.round(e.lagl ?? 120), f = v => Math.round(v ?? 0), g = k => d[k] || d[{ DrSh: 'dropShadowMulti', IrSh: 'innerShadowMulti', SoFi: 'solidFillMulti', GrFl: 'gradientFillMulti', FrFX: 'frameFXMulti' }[k]]?.[0];
    let e; if (d.masterFXSwitch === false) return s;
    if (on(e = g('DrSh'))) Object.assign(s.shadow, { on: true, color: colorOf(e['Clr ']), opacity: f(e.Opct), angle: A(e), distance: f(e.Dstn), size: f(e.blur) });
    if (on(e = g('IrSh'))) Object.assign(s.innerShadow, { on: true, color: colorOf(e['Clr ']), opacity: f(e.Opct), angle: A(e), distance: f(e.Dstn), size: f(e.blur) });
    if (on(e = d.OrGl)) Object.assign(s.glow, { on: true, color: e['Clr '] ? colorOf(e['Clr ']) : '#ffe08a', opacity: f(e.Opct), size: f(e.blur) });
    if (on(e = d.IrGl)) Object.assign(s.innerGlow, { on: true, color: e['Clr '] ? colorOf(e['Clr ']) : '#ffe08a', opacity: f(e.Opct), size: f(e.blur) });
    if (on(e = d.ebbl)) Object.assign(s.bevel, { on: true, depth: f(e.srgR), size: f(e.blur), soften: f(e.Sftn), angle: A(e), altitude: f(e.Lald ?? 30), hi: colorOf(e.hglC), hiOp: f(e.hglO), lo: colorOf(e.sdwC), loOp: f(e.sdwO) });
    if (on(e = d.ChFX)) Object.assign(s.satin, { on: true, color: colorOf(e['Clr ']), opacity: f(e.Opct), angle: A(e), distance: f(e.Dstn), size: f(e.blur) });
    if (on(e = g('SoFi'))) Object.assign(s.overlay, { on: true, color: colorOf(e['Clr ']), opacity: f(e.Opct) });
    if (on(e = g('GrFl')) && gradientOf(e.Grad)) Object.assign(s.gradient, { on: true, stops: gradientOf(e.Grad), type: GT[e.Type] || 'linear', angle: f(e.Angl), opacity: f(e.Opct), reverse: !!e.Rvrs });
    if (on(e = g('FrFX'))) Object.assign(s.stroke, { on: true, color: colorOf(e['Clr ']), size: f(e['Sz  ']), opacity: f(e.Opct) });
    return s;
  }
  // capas de ajuste y relleno
  const ADJ = {
    'levl': r => { r.u16(); const o = {}; ['rgb', 'r', 'g', 'b'].forEach(k => { const v = [r.u16(), r.u16(), r.u16(), r.u16(), r.u16()]; o[k] = { inBlack: v[0], inWhite: v[1], outBlack: v[2], outWhite: v[3], gamma: v[4] / 100 }; }); return ['levels', { scopes: o }]; },
    'curv': r => { const map = r.u8(); r.u16(); const bits = r.u32(), c = { rgb: [[0, 0], [255, 255]], r: [[0, 0], [255, 255]], g: [[0, 0], [255, 255]], b: [[0, 0], [255, 255]] }; ['rgb', 'r', 'g', 'b'].forEach((k, i) => { if (!(bits >> i & 1)) return; if (map) { const m = r.bytes(256); c[k] = Array.from({ length: 17 }, (_, j) => { const x = Math.min(255, j * 16); return [x, m[x]]; }); } else c[k] = Array.from({ length: r.u16() }, () => { const y = r.u16(); return [r.u16(), y]; }); }); return ['curves', { curves: c }]; },
    'hue2': r => { r.u16(); const col = r.u8(); r.u8(); const t = () => ({ hue: r.i16(), saturation: r.i16(), lightness: r.i16() }), a = t(), o = { master: t() }; RANGES.forEach(k => { r.p += 8; o[k] = t(); }); if (col) o.master = { hue: a.hue > 180 ? a.hue - 360 : a.hue, saturation: a.saturation * 2 - 100, lightness: a.lightness }; return ['hueSat', { scopes: o, colorize: !!col }]; },
    'blnc': r => { const v = {}; ['s', 'm', 'h'].forEach(k => ['CR', 'MG', 'YB'].forEach(c => { v[k + c] = r.i16(); })); v.preserve = !!r.u8(); return ['colorBalance', v]; },
    'brit': r => ['brightnessContrast', { brightness: r.i16(), contrast: r.i16() }], 'nvrt': () => ['invert', {}], 'post': r => ['posterize', { levels: r.u16() }], 'thrs': r => ['threshold', { level: r.u16() }],
    'expA': r => { r.u16(); return ['exposure', { exposure: r.f32(), offset: r.f32(), gamma: r.f32() }]; },
    'mixr': r => { r.u16(); const mono = r.u16(), v = { mono: !!mono }; (mono ? ['r'] : ['r', 'g', 'b']).forEach(k => { v[k + 'r'] = r.i16(); v[k + 'g'] = r.i16(); v[k + 'b'] = r.i16(); r.i16(); v[k + 'c'] = r.i16(); }); return ['channelMixer', v]; },
    'selc': r => { r.u16(); const m = r.u16(), o = {}; r.p += 8; SELC.forEach(k => { o[k] = { cyan: r.i16(), magenta: r.i16(), yellow: r.i16(), black: r.i16() }; }); return ['selectiveColor', { scopes: o, method: m ? 'absolute' : 'relative' }]; },
    'phfl': r => { const ver = r.u16(); let color = '#ec8a00'; if (ver === 2) { const sp = r.u16(), v = [r.u16(), r.u16(), r.u16(), r.u16()]; if (sp === 0) color = '#' + Utils.rgbToHex(v[0] / 257, v[1] / 257, v[2] / 257); } else r.p += 12; return ['photoFilter', { color, density: r.u32(), preserve: !!r.u8() }]; },
    'vibA': r => { r.u32(); const d = descriptor(r); return ['vibrance', { vibrance: d.vibrance || 0, saturation: d.Strt || 0 }]; },
    'blwh': r => { r.u32(); const d = descriptor(r); return ['blackWhite', { reds: d['Rd  '], yellows: d['Yllw'], greens: d['Grn '], cyans: d['Cyn '], blues: d['Bl  '], magentas: d['Mgnt'], tint: !!d.useTint, tintColor: d.tintColor ? colorOf(d.tintColor) : '#e1c39b' }]; },
  };
  const available = font => { const c = nc(1, 1).getContext('2d'), w = f => { c.font = `40px ${f}`; return c.measureText('mmmMMMwwiil10@').width; }; return ['monospace', 'serif'].every(b => w(`"${font}",${b}`) !== w(b)); };
  // texto editable solo si la fuente existe en este equipo; si no, quedan sus píxeles
  function textOf(r) {
    r.u16(); const m = [r.f64(), r.f64(), r.f64(), r.f64(), r.f64(), r.f64()]; r.u16(); r.u32(); const d = descriptor(r), raw = d.EngineData; if (!raw) return null;
    let e = ''; for (let i = 0; i < raw.length; i++) e += String.fromCharCode(raw[i]);
    const num = (re, def) => { const x = e.match(re); return x ? parseFloat(x[1]) : def; }, fonts = [...e.matchAll(/\/Name \(\xfe\xff((?:\\[^]|[^\\)])*)\)\s*\/Script/g)].map(x => x[1].replace(/\\([()\\])/g, '$1').replace(/\0/g, '')), style = e.slice(e.indexOf('/StyleSheetData')), fi = +(style.match(/\/Font (\d+)/)?.[1] || 0), ps = fonts[fi] || ''; if (!ps) return null;
    const faux = k => style.match(new RegExp('/' + k + ' (true|false)'))?.[1] === 'true', bold = /Bold|Black|Heavy/i.test(ps) || faux('FauxBold'), italic = /Italic|Oblique/i.test(ps) || faux('FauxItalic'), font = ps.replace(/[-_]?(PSMT|MT)$/, '').split('-')[0].replace(/(Bold|Italic|MT|PS)+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2'); if (!available(font)) return null;
    const col = style.match(/\/FillColor[\s\S]*?\/Values \[([^\]]*)\]/)?.[1].trim().split(/\s+/).map(Number), size = num(/\/FontSize ([\d.]+)/, 24), lead = /\/AutoLeading false/.test(style) ? num(/\/Leading ([\d.]+)/, size * 1.2) / size : 1.2, just = +(e.match(/\/Justification (\d)/)?.[1] || 0), box = e.match(/\/BoxBounds \[\s*([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/);
    return { content: String(d['Txt '] || '').replace(/\r/g, '\n').replace(/\x03/g, '\n'), font, size, bold, italic, color: col && col.length > 3 ? '#' + Utils.rgbToHex(col[1] * 255, col[2] * 255, col[3] * 255) : '#000000', align: ['left', 'right', 'center', 'justify'][just] || 'left', tracking: num(/\/Tracking ([-\d.]+)/, 0), leading: lead, m: m.slice(0, 4), x: m[4], y: m[5] + (box ? size * 0.8 * m[3] : 0), box: box ? Math.round(+box[3]) : 0 };
  }

  async function inflate(bytes) { const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer()); }
  function unpack(src, at, len, out, o, max) { const end = at + len, lim = o + max; while (at < end && o < lim) { let n = src[at++]; if (n > 128) { const v = src[at++]; for (n = 257 - n; n-- && o < lim;) out[o++] = v; } else if (n < 128) for (n++; n-- && o < lim;) out[o++] = src[at++]; } }
  // plano de un canal → Uint8 de w × h
  async function plane(bytes, comp, w, h, depth, big, rowsAt) {
    const bpc = depth / 8, row = w * bpc; let d = new Uint8Array(row * h);
    if (comp === 0) d.set(bytes.subarray(0, d.length));
    else if (comp === 1) { const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), sz = big ? 4 : 2; let p = rowsAt ? rowsAt.p : h * sz; for (let y = 0; y < h; y++) { const n = rowsAt ? rowsAt.len[y] : big ? v.getUint32(y * 4) : v.getUint16(y * 2); unpack(bytes, p, n, d, y * row, row); p += n; } }
    else {
      const z = await inflate(bytes); d.set(z.subarray(0, d.length));
      if (comp === 3) {
        if (bpc === 1) for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) d[y * w + x] += d[y * w + x - 1];
        else if (bpc === 2) for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) { const i = y * row + x * 2, v = ((d[i] << 8 | d[i + 1]) + (d[i - 2] << 8 | d[i - 1])) & 65535; d[i] = v >> 8; d[i + 1] = v; }
        else for (let y = 0; y < h; y++) { const q = d.subarray(y * row, (y + 1) * row); for (let x = 1; x < row; x++) q[x] += q[x - 1]; const c = q.slice(); for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) q[x * 4 + k] = c[k * w + x]; }
      }
    }
    if (bpc === 1) return d; const o = new Uint8Array(w * h);
    if (bpc === 2) for (let i = 0; i < o.length; i++) o[i] = d[i * 2]; else { const v = new DataView(d.buffer); for (let i = 0; i < o.length; i++) o[i] = Math.min(255, Math.max(0, Math.pow(Math.max(0, v.getFloat32(i * 4)), 1 / 2.2) * 255)); } return o;
  }
  function toRGBA(mode, ch, pal, n) {
    const o = new Uint8ClampedArray(n * 4), a = ch[-1]; for (let i = 0, j = 0; i < n; i++, j += 4) {
      let r, g, b; const c0 = ch[0] ? ch[0][i] : 0;
      if (mode === 4) { const k = ch[3] ? ch[3][i] / 255 : 1; r = c0 * k; g = (ch[1]?.[i] ?? 0) * k; b = (ch[2]?.[i] ?? 0) * k; }
      else if (mode === 9) { const L = c0 / 2.55, fy = (L + 16) / 116, fx = fy + (ch[1][i] - 128) / 500, fz = fy - (ch[2][i] - 128) / 200, q = t => t > 0.2069 ? t ** 3 : (t - 16 / 116) / 7.787, X = q(fx) * 0.9643, Y = q(fy), Z = q(fz) * 0.8251, G = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); r = G(3.1339 * X - 1.6169 * Y - 0.4906 * Z); g = G(-0.9788 * X + 1.9161 * Y + 0.0335 * Z); b = G(0.0719 * X - 0.229 * Y + 1.4052 * Z); }
      else if (mode === 2) { r = pal[c0]; g = pal[c0 + 256]; b = pal[c0 + 512]; } else if (mode === 3) { r = c0; g = ch[1]?.[i] ?? 0; b = ch[2]?.[i] ?? 0; } else r = g = b = c0;
      o[j] = r; o[j + 1] = g; o[j + 2] = b; o[j + 3] = a ? a[i] : 255;
    } return o;
  }
  const place = (rgba, w, h, x, y, W, H) => { const c = nc(W, H); c.getContext('2d').putImageData(new ImageData(rgba, w, h), x, y); return c; };

  async function read(buf) {
    const r = new Reader(buf); if (r.str(4) !== '8BPS') throw new Error('No es un PSD'); const big = r.u16() === 2; r.p += 6;
    const nch = r.u16(), H = r.u32(), W = r.u32(), depth = r.u16(), mode = r.u16(); if (depth < 8) throw new Error('El modo Mapa de bits no es compatible'); if (![1, 2, 3, 4, 8, 9].includes(mode)) throw new Error('Modo de color no compatible');
    if (W > 12000 || H > 12000) throw new Error('El documento es demasiado grande para el navegador');
    const pal = r.bytes(r.u32()).slice(), guides = { v: [], h: [] }, names = [], warn = new Set(); if (mode === 4) warn.add('CMYK convertido a RGB'); if (mode === 9) warn.add('Lab convertido a RGB'); if (depth > 8) warn.add(`${depth} bits convertidos a 8`);
    const resEnd = r.u32() + r.p; while (r.p < resEnd - 8) { if (r.str(4) !== '8BIM') break; const id = r.u16(); const nl = r.u8(); r.p += nl + (nl % 2 ? 0 : 1); const len = r.u32(), q = r.p; if (id === 1032) { r.p += 12; let n = r.u32(); while (n--) { const p = r.i32() / 32; (r.u8() ? guides.h : guides.v).push(p); } } if (id === 1045) while (r.p < q + len) names.push(r.uni()); r.p = q + len + len % 2; } r.p = resEnd;
    const lmLen = big ? r.u64() : r.u32(), lmEnd = r.p + lmLen, list = [];
    let transp = 0;
    const layersAt = async () => {
      let count = r.i16(); if (count < 0) { transp = 1; count = -count; } const rec = [];
      while (count--) {
        const l = { top: r.i32(), left: r.i32(), bottom: r.i32(), right: r.i32(), ch: [], x: {} }; let n = r.u16(); while (n--) l.ch.push([r.i16(), big ? r.u64() : r.u32()]);
        r.p += 4; l.blend = r.str(4); l.op = r.u8(); l.clip = r.u8(); l.flags = r.u8(); r.p++; const end = r.u32() + r.p, ml = r.u32(), me = r.p + ml;
        if (ml) { l.mask = { top: r.i32(), left: r.i32(), bottom: r.i32(), right: r.i32(), def: r.u8(), flags: r.u8(), density: 100, feather: 0 }; if (l.mask.flags & 16 && r.p < me) { const b = r.u8(); if (b & 1) l.mask.density = r.u8() / 2.55; if (b & 2) l.mask.feather = r.f64(); } } r.p = me;
        r.skip(); const s0 = r.p, nl = r.u8(); l.name = r.str(nl); r.p = s0 + Math.ceil((nl + 1) / 4) * 4;
        while (r.p < end - 11) { const sg = r.str(4); if (sg !== '8BIM' && sg !== '8B64') break; const k = r.str(4), len = big && ['LMsk', 'Lr16', 'Lr32', 'Layr', 'Mt16', 'Mt32', 'Mtrn', 'Alph', 'FMsk', 'lnk2', 'FEid', 'FXid', 'PxSD'].includes(k) ? r.u64() : r.u32(); l.x[k] = [r.p, len]; r.p += len + (len % 2); } r.p = end; rec.push(l);
      }
      for (const l of rec) { l.data = {}; for (const [id, len] of l.ch) { const s = r.p, m = id < -1 ? l.mask : null, w = m ? m.right - m.left : l.right - l.left, h = m ? m.bottom - m.top : l.bottom - l.top; if (w > 0 && h > 0 && len > 2 && id >= -2) { const comp = r.u16(); l.data[id] = await plane(r.b.subarray(s + 2, s + len), comp, w, h, depth, big); } r.p = s + len; } list.push(l); }
    };
    if (lmLen) {
      const li = big ? r.u64() : r.u32(), e = r.p + li; if (li) await layersAt(); r.p = e;
      if (r.p < lmEnd) { r.skip(); while (r.p < lmEnd - 12) { const sg = r.str(4); if (sg !== '8BIM' && sg !== '8B64') break; const k = r.str(4), len = big && ['Lr16', 'Lr32', 'Layr', 'lnk2', 'Mt16', 'FEid', 'FXid', 'Patt'].includes(k) && k !== 'Patt' ? r.u64() : r.u32(), s = r.p; if ((k === 'Lr16' || k === 'Lr32') && !list.length) await layersAt(); r.p = s + Math.ceil(len / 4) * 4; } }
    }
    r.p = lmEnd;
    // imagen combinada: fondo sin capas y canales alfa
    const merged = async () => { if (r.p >= buf.byteLength - 2) return null; const comp = r.u16(), out = []; if (comp === 1) { const lens = Array.from({ length: nch * H }, () => big ? r.u32() : r.u16()); let p = r.p; for (let c = 0; c < nch; c++) { const len = lens.slice(c * H, (c + 1) * H); out.push(await plane(r.b, 1, W, H, depth, big, { p, len })); p += len.reduce((a, b) => a + b, 0); } } else { const z = comp === 0 ? r.b.subarray(r.p) : await inflate(r.b.subarray(r.p)), n = W * H * depth / 8; for (let c = 0; c < nch; c++) out.push(await plane(z.subarray(c * n, (c + 1) * n), 0, W, H, depth, big)); } return out; };
    const base = { 1: 1, 2: 1, 3: 3, 4: 4, 8: 1, 9: 3 }[mode], flat = !list.length || nch > base ? await merged() : null, layers = [], stack = [];
    if (!list.length) { if (!flat) throw new Error('PSD sin contenido'); const ch = {}; for (let i = 0; i < base; i++) ch[i] = flat[i]; const l = Layers.createLayer('Fondo', W, H); l.canvas = place(toRGBA(mode, ch, pal, W * H), W, H, 0, 0, W, H); layers.push(l); }
    for (const q of list) {
      const x = k => q.x[k] ? new Reader(buf, ...q.x[k]) : null, sect = x('lsct') || x('lsdk'), type = sect ? sect.u32() : 0;
      if (type === 3) { stack.push([]); continue; }
      const w = q.right - q.left, h = q.bottom - q.top, l = Layers.createLayer(x('luni')?.uni() || q.name, 1, 1); let key = q.blend;
      if (type === 1 || type === 2) { if (q.x[q.x.lsct ? 'lsct' : 'lsdk'][1] >= 12) { sect.str(4); key = sect.str(4); } l.kind = 'group'; l.open = type === 1; (stack.pop() || []).forEach(c => { c.group = l.id; }); }
      else {
        const ak = Object.keys(ADJ).find(k => q.x[k]); let done = false;
        if (ak) try { const [k, p] = ADJ[ak](x(ak)); l.kind = 'adj'; l.adj = { key: k, params: Adjust.defaults(k, p) }; done = true; } catch (_) { warn.add('alguna capa de ajuste no se pudo leer'); }
        if (!done && q.x.SoCo) try { const s = x('SoCo'); s.u32(); l.gen = { type: 'solid', color: colorOf(descriptor(s)['Clr ']) }; l.canvas = nc(W, H); l._gen = true; done = true; } catch (_) { l.gen = null; }
        if (!done && q.x.GdFl) try { const s = x('GdFl'); s.u32(); const d = descriptor(s), st = gradientOf(d.Grad); if (st) { l.gen = { type: 'gradient', kind: GT[d.Type] || 'linear', stops: st, angle: d.Angl ?? 90, reverse: !!d.Rvrs, scale: d['Scl '] ?? 100 }; l.canvas = nc(W, H); l._gen = true; done = true; } } catch (_) { l.gen = null; }
        if (!done) { l.canvas = w > 0 && h > 0 ? place(toRGBA(mode, q.data, pal, w * h), w, h, q.left, q.top, W, H) : nc(W, H); if (q.x.TySh) try { const t = textOf(x('TySh')); if (t) { l.text = t; l._gen = true; } else warn.add('textos sin su fuente: se abren como píxeles'); } catch (_) { /* se queda como píxeles */ } if (['grdm', 'clrL'].some(k => q.x[k])) warn.add(`«${l.name}» usa un ajuste no compatible`); if (q.x.SoLd || q.x.SoLE) warn.add('objetos inteligentes abiertos como píxeles'); }
      }
      stack.length ? stack.at(-1).push(l) : 0; l.blendMode = BLEND[key] || 'source-over'; l.opacity = Math.round(q.op / 2.55); l.clip = !!q.clip; l.visible = !(q.flags & 2); if (q.x.iOpa) l.fill = Math.round(x('iOpa').u8() / 2.55); if (q.x.lspf) { const f = x('lspf').u32(); l.lockAlpha = !!(f & 1); l.locked = !!(f & 4 && f & 2); }
      const fx = q.x.lfx2 || q.x.lmfx; if (fx) try { const s = new Reader(buf, ...fx); s.u32(); s.u32(); l.styles = effects(descriptor(s)); } catch (_) { warn.add('algún estilo de capa no se pudo leer'); }
      const m = q.mask; if (m && (q.data[-2] || q.ch.some(c => c[0] === -2))) { l.mask = nc(W, H); const c = l.mask.getContext('2d'); c.fillStyle = `rgb(${m.def},${m.def},${m.def})`; c.fillRect(0, 0, W, H); const d = q.data[-2], mw = m.right - m.left, mh = m.bottom - m.top; if (d) { const im = new ImageData(mw, mh); for (let i = 0; i < d.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = d[i]; im.data[i * 4 + 3] = 255; } c.putImageData(im, m.left, m.top); } l.maskEnabled = !(m.flags & 2); l.maskDensity = Math.round(m.density); l.maskFeather = m.feather; }
      if (l.kind === 'group') l.canvas = nc(1, 1); layers.push(l);
    }
    const alphas = [], skip = transp && nch > base ? 1 : 0, nm = names.length >= nch - base ? names.slice(skip) : names; if (flat) for (let i = base + skip; i < nch; i++) { const c = nc(W, H), im = new ImageData(W, H); for (let k = 0; k < W * H; k++) { im.data[k * 4] = im.data[k * 4 + 1] = im.data[k * 4 + 2] = flat[i][k]; im.data[k * 4 + 3] = 255; } c.getContext('2d').putImageData(im, 0, 0); alphas.push({ name: nm[i - base - skip] || `Alfa ${i - base - skip + 1}`, canvas: c }); }
    return { w: W, h: H, layers, alphas, guides, warn: [...warn] };
  }

  // ── Escritura ─────────────────────────────────────────────────────────────
  class Writer {
    constructor() { this.b = new Uint8Array(1 << 16); this.v = new DataView(this.b.buffer); this.p = 0; }
    need(n) { if (this.p + n <= this.b.length) return; const a = new Uint8Array(Math.max(this.b.length * 2, this.p + n)); a.set(this.b.subarray(0, this.p)); this.b = a; this.v = new DataView(a.buffer); }
    u8(v) { this.need(1); this.b[this.p++] = v; } u16(v) { this.need(2); this.v.setUint16(this.p, v); this.p += 2; } i16(v) { this.need(2); this.v.setInt16(this.p, Math.round(v)); this.p += 2; }
    u32(v) { this.need(4); this.v.setUint32(this.p, v); this.p += 4; } i32(v) { this.need(4); this.v.setInt32(this.p, v); this.p += 4; } f32(v) { this.need(4); this.v.setFloat32(this.p, v); this.p += 4; } f64(v) { this.need(8); this.v.setFloat64(this.p, v); this.p += 8; }
    str(s) { for (const c of s) this.u8(c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63); } bytes(a) { this.need(a.length); this.b.set(a, this.p); this.p += a.length; }
    uni(s, z = true) { const t = z ? s + '\0' : s; this.u32(t.length); for (let i = 0; i < t.length; i++) this.u16(t.charCodeAt(i)); }
    // escribe un bloque con su longitud delante
    block(fn, pad = 1) { const at = this.p; this.u32(0); fn(); while ((this.p - at) % pad) this.u8(0); this.v.setUint32(at, this.p - at - 4); }
    info(key, fn) { this.str('8BIM' + key); this.block(() => { fn(); }, 4); }
    get done() { return this.b.subarray(0, this.p); }
  }
  // descriptor: valores como ['tipo', …]
  const D = { b: v => ['bool', v], n: v => ['doub', v], pc: v => ['UntF', '#Prc', v], px: v => ['UntF', '#Pxl', v], an: v => ['UntF', '#Ang', v], e: (t, v) => ['enum', t, v], t: v => ['TEXT', v], o: (c, v) => ['Objc', c, v], l: v => ['VlLs', v] };
  function putDesc(w, cls, o) {
    const id = s => { if (s.length === 4) w.u32(0); else w.u32(s.length); w.str(s); }, val = v => { w.str(v[0]); switch (v[0]) { case 'bool': w.u8(v[1] ? 1 : 0); break; case 'doub': w.f64(v[1]); break; case 'UntF': w.str(v[1]); w.f64(v[2]); break; case 'enum': id(v[1]); id(v[2]); break; case 'TEXT': w.uni(v[1]); break; case 'long': w.i32(v[1]); break; case 'Objc': putDesc(w, v[1], v[2]); break; default: w.u32(v[1].length); v[1].forEach(val); } };
    w.uni(''); id(cls); const k = Object.keys(o); w.u32(k.length); k.forEach(q => { id(q); val(o[q]); });
  }
  const rgb = h => { const c = Utils.hexToRgb(h.slice(1)); return D.o('RGBC', { 'Rd  ': D.n(c.r), 'Grn ': D.n(c.g), 'Bl  ': D.n(c.b) }); };
  const linear = () => D.o('ShpC', { 'Nm  ': D.t('Linear'), 'Crv ': D.l([D.o('CrPt', { 'Hrzn': D.n(0), 'Vrtc': D.n(0) }), D.o('CrPt', { 'Hrzn': D.n(255), 'Vrtc': D.n(255) })]) });
  const gradDesc = st => D.o('Grdn', { 'Nm  ': D.t('Personalizado'), 'GrdF': D.e('GrdF', 'CstS'), 'Intr': D.n(4096), 'Clrs': D.l(st.map(([p, c]) => D.o('Clrt', { 'Clr ': rgb(c), 'Type': D.e('Clry', 'UsrS'), 'Lctn': ['long', Math.round(p * 4096)], 'Mdpn': ['long', 50] }))), 'Trns': D.l(st.map(([p, , a]) => D.o('TrnS', { 'Opct': D.pc((a ?? 1) * 100), 'Lctn': ['long', Math.round(p * 4096)], 'Mdpn': ['long', 50] }))) });
  function styleDesc(s) {
    const o = { 'Scl ': D.pc(100), masterFXSwitch: D.b(true) }, head = m => ({ enab: D.b(true), present: D.b(true), showInDialog: D.b(true), 'Md  ': D.e('BlnM', m) });
    const sh = (q, m) => ({ ...head(m), 'Clr ': rgb(q.color), 'Opct': D.pc(q.opacity), 'uglg': D.b(false), 'lagl': D.an(q.angle), 'Dstn': D.px(q.distance), 'Ckmt': D.px(0), 'blur': D.px(q.size), 'Nose': D.pc(0), 'AntA': D.b(false), 'TrnS': linear() });
    if (s.shadow.on) o.DrSh = D.o('DrSh', { ...sh(s.shadow, 'Mltp'), layerConceals: D.b(true) }); if (s.innerShadow.on) o.IrSh = D.o('IrSh', sh(s.innerShadow, 'Mltp'));
    const gl = q => ({ ...head('Scrn'), 'Clr ': rgb(q.color), 'Opct': D.pc(q.opacity), 'GlwT': D.e('BETE', 'SfBL'), 'Ckmt': D.px(0), 'blur': D.px(q.size), 'Nose': D.pc(0), 'ShdN': D.pc(0), 'AntA': D.b(false), 'TrnS': linear(), 'Inpr': D.pc(50) });
    if (s.glow.on) o.OrGl = D.o('OrGl', gl(s.glow)); if (s.innerGlow.on) o.IrGl = D.o('IrGl', { ...gl(s.innerGlow), glwS: D.e('IGSr', 'SrcE') });
    const b = s.bevel; if (b.on) o.ebbl = D.o('ebbl', { enab: D.b(true), present: D.b(true), showInDialog: D.b(true), hglM: D.e('BlnM', 'Scrn'), hglC: rgb(b.hi), hglO: D.pc(b.hiOp), sdwM: D.e('BlnM', 'Mltp'), sdwC: rgb(b.lo), sdwO: D.pc(b.loOp), bvlT: D.e('bvlT', 'SfBL'), bvlS: D.e('BESl', 'InrB'), uglg: D.b(false), lagl: D.an(b.angle), Lald: D.an(b.altitude), srgR: D.pc(b.depth), blur: D.px(b.size), bvlD: D.e('BESs', 'In  '), TrnS: linear(), antialiasGloss: D.b(false), Sftn: D.px(b.soften), useShape: D.b(false), useTexture: D.b(false) });
    const c = s.satin; if (c.on) o.ChFX = D.o('ChFX', { ...head('Mltp'), 'Clr ': rgb(c.color), AntA: D.b(true), Invr: D.b(true), Opct: D.pc(c.opacity), lagl: D.an(c.angle), Dstn: D.px(c.distance), blur: D.px(c.size), MpgS: linear() });
    if (s.overlay.on) o.SoFi = D.o('SoFi', { ...head('Nrml'), Opct: D.pc(s.overlay.opacity), 'Clr ': rgb(s.overlay.color) });
    const g = s.gradient; if (g.on) o.GrFl = D.o('GrFl', { ...head('Nrml'), Opct: D.pc(g.opacity), Grad: gradDesc(g.stops), Angl: D.an(g.angle), Type: D.e('GrdT', Object.keys(GT).find(k => GT[k] === g.type)), Rvrs: D.b(g.reverse), Dthr: D.b(false), Algn: D.b(true), 'Scl ': D.pc(100) });
    const t = s.stroke; if (t.on) o.FrFX = D.o('FrFX', { enab: D.b(true), present: D.b(true), showInDialog: D.b(true), Styl: D.e('FStl', 'OutF'), PntT: D.e('FrFl', 'SClr'), 'Md  ': D.e('BlnM', 'Nrml'), Opct: D.pc(t.opacity), 'Sz  ': D.px(t.size), 'Clr ': rgb(t.color) }); return o;
  }
  const PUT = {
    levels: ['levl', (w, p) => { w.u16(2); for (let i = 0; i < 29; i++) { const s = p.scopes[['rgb', 'r', 'g', 'b'][i]]; (s ? [s.inBlack, s.inWhite, s.outBlack, s.outWhite, s.gamma * 100] : [0, 255, 0, 255, 100]).forEach(v => w.u16(Math.round(v))); } }],
    curves: ['curv', (w, p) => { w.u8(0); w.u16(1); w.u32(15); ['rgb', 'r', 'g', 'b'].forEach(k => { const c = p.curves[k].slice(0, 19); w.u16(c.length); c.forEach(([x, y]) => { w.u16(y); w.u16(x); }); }); }],
    hueSat: ['hue2', (w, p) => { const m = p.scopes.master, t = s => { w.i16(s.hue); w.i16(s.saturation); w.i16(s.lightness); }; w.u16(2); w.u8(p.colorize ? 1 : 0); w.u8(0); t(p.colorize ? { hue: (m.hue + 360) % 360, saturation: (m.saturation + 100) / 2, lightness: m.lightness } : { hue: 0, saturation: 25, lightness: 0 }); t(p.colorize ? { hue: 0, saturation: 0, lightness: 0 } : m); RANGES.forEach((k, i) => { const c = i * 60; [c + 315, c + 345, c + 15, c + 45].forEach(v => w.i16(v % 360)); t(p.scopes[k]); }); }],
    colorBalance: ['blnc', (w, p) => { ['s', 'm', 'h'].forEach(k => ['CR', 'MG', 'YB'].forEach(c => w.i16(p[k + c]))); w.u8(p.preserve ? 1 : 0); w.u8(0); }],
    brightnessContrast: ['brit', (w, p) => { w.i16(p.brightness); w.i16(p.contrast); w.i16(127); w.u8(0); w.u8(0); }], invert: ['nvrt', () => {}], posterize: ['post', (w, p) => { w.u16(p.levels); w.u16(0); }], threshold: ['thrs', (w, p) => { w.u16(p.level); w.u16(0); }],
    exposure: ['expA', (w, p) => { w.u16(1); w.f32(p.exposure); w.f32(p.offset); w.f32(p.gamma); w.u16(0); }],
    channelMixer: ['mixr', (w, p) => { const c = k => { w.i16(p[k + 'r']); w.i16(p[k + 'g']); w.i16(p[k + 'b']); w.i16(0); w.i16(p[k + 'c']); }, z = n => { for (let i = 0; i < n * 5; i++) w.i16(0); }; w.u16(1); w.u16(p.mono ? 1 : 0); if (p.mono) { c('r'); z(3); } else { c('r'); c('g'); c('b'); z(1); } }],
    selectiveColor: ['selc', (w, p) => { w.u16(1); w.u16(p.method === 'absolute' ? 1 : 0); w.u32(0); w.u32(0); SELC.forEach(k => { const s = p.scopes[k]; [s.cyan, s.magenta, s.yellow, s.black].forEach(v => w.i16(v)); }); }],
    photoFilter: ['phfl', (w, p) => { const c = Utils.hexToRgb(p.color.slice(1)); w.u16(2); w.u16(0); w.u16(c.r * 257); w.u16(c.g * 257); w.u16(c.b * 257); w.u16(0); w.u32(p.density); w.u8(p.preserve ? 1 : 0); w.u8(0); w.u16(0); }],
    vibrance: ['vibA', (w, p) => { w.u32(16); putDesc(w, 'null', { vibrance: ['long', p.vibrance], Strt: ['long', p.saturation] }); }],
    blackWhite: ['blwh', (w, p) => { w.u32(16); putDesc(w, 'null', { 'Rd  ': ['long', p.reds], Yllw: ['long', p.yellows], 'Grn ': ['long', p.greens], 'Cyn ': ['long', p.cyans], 'Bl  ': ['long', p.blues], Mgnt: ['long', p.magentas], useTint: D.b(p.tint), tintColor: rgb(p.tintColor), bwPresetKind: ['long', 1], blackAndWhitePresetFileName: D.t('') }); }],
  };
  function packRow(src, at, n, out) { let i = at; const end = at + n; while (i < end) { let r = 1; while (i + r < end && r < 128 && src[i + r] === src[i]) r++; if (r > 2) { out.push(257 - r, src[i]); i += r; } else { const s = i; while (i < end && i - s < 128 && !(i + 2 < end && src[i] === src[i + 1] && src[i] === src[i + 2])) i++; out.push(i - s - 1); for (let k = s; k < i; k++) out.push(src[k]); } } }
  function packed(pl, w, h) { const len = [], data = []; for (let y = 0; y < h; y++) { const o = []; packRow(pl, y * w, w, o); len.push(o.length); data.push(Uint8Array.from(o)); } return { len, data }; }
  const split = (d, c) => { const o = new Uint8Array(d.length / 4); for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + c]; return o; };

  function write() {
    const { width: W, height: H } = Layers.getSize(), w = new Writer(), alphas = Channels.getList(), g = Guides.getState(), rec = [], lost = new Set();
    w.str('8BPS'); w.u16(1); w.u32(0); w.u16(0); w.u16(4 + alphas.length); w.u32(H); w.u32(W); w.u16(8); w.u16(3); w.u32(0);
    const res = (id, fn) => { w.str('8BIM'); w.u16(id); w.u16(0); const s = w.p; w.block(fn); if ((w.p - s) % 2) w.u8(0); };
    w.block(() => {
      res(1005, () => { w.u32(72 * 65536); w.u16(1); w.u16(1); w.u32(72 * 65536); w.u16(1); w.u16(1); });
      res(1006, () => { ['Transparency', ...alphas.map(a => a.name)].forEach(n => { const s = n.slice(0, 250); w.u8(s.length); w.str(s); }); }); res(1045, () => { ['Transparency', ...alphas.map(a => a.name)].forEach(n => w.uni(n)); });
      if (g.v.length + g.h.length) res(1032, () => { w.u32(1); w.u32(576); w.u32(576); w.u32(g.v.length + g.h.length); g.v.forEach(p => { w.i32(p * 32); w.u8(0); }); g.h.forEach(p => { w.i32(p * 32); w.u8(1); }); });
    });
    const end = { end: true };
    // orden del archivo: cierre de grupo, contenido, cabecera de grupo
    const walk = gid => Layers.childrenOf(gid).forEach(l => { if (l.kind === 'group') { rec.push(end); walk(l.id); } rec.push(l); }); walk(null);
    w.block(() => {
      w.block(() => {
        w.i16(-rec.length); const body = [];
        rec.forEach(l => {
          let b = { x: 0, y: 0, w: 0, h: 0 }; const adj = l.adj && PUT[l.adj.key], live = l.end || l.kind === 'group' || l.adj || l.gen?.type === 'solid'; if (l.adj && !adj) lost.add(l.name); if (l.text) lost.add('textos (como píxeles)'); if (l.vector) lost.add('formas (como píxeles)'); if (l.smart) lost.add('objetos inteligentes (como píxeles)'); if (l.gen && l.gen.type !== 'solid') lost.add('rellenos de degradado o motivo (como píxeles)');
          if (!live) b = Warp.alphaBounds(l.display || l.canvas) || b;
          const px = b.w ? (l.display || l.canvas).getContext('2d').getImageData(b.x, b.y, b.w, b.h).data : null, ch = [-1, 0, 1, 2].map(c => [c, b.w ? packed(split(px, c < 0 ? 3 : c), b.w, b.h) : null]);
          if (l.mask) { const m = Layers.getMaskAlpha(l).getContext('2d').getImageData(0, 0, W, H).data; ch.push([-2, packed(split(m, 3), W, H)]); }
          w.i32(b.y); w.i32(b.x); w.i32(b.y + b.h); w.i32(b.x + b.w); w.u16(ch.length); ch.forEach(([id, p]) => { w.i16(id); w.u32(p ? 2 + p.len.length * 2 + p.len.reduce((a, c) => a + c, 0) : 2); }); body.push(ch);
          const key = l.kind === 'group' && l.blendMode === 'pass-through' ? 'pass' : KEY[l.blendMode] || 'norm'; w.str('8BIM' + (key === 'pass' ? 'norm' : key)); w.u8(l.end ? 255 : Math.round(l.opacity * 2.55)); w.u8(l.clip ? 1 : 0); w.u8((l.end || l.visible ? 0 : 2) | (live ? 24 : 8)); w.u8(0);
          w.block(() => {
            if (l.mask) { w.u32(20); w.i32(0); w.i32(0); w.i32(H); w.i32(W); w.u8(255); w.u8(l.maskEnabled ? 0 : 2); w.u16(0); } else w.u32(0); w.u32(0);
            const name = l.end ? '</Layer group>' : l.name, s = name.slice(0, 31), p0 = w.p; w.u8(s.length); w.str(s); while ((w.p - p0) % 4) w.u8(0);
            w.info('luni', () => w.uni(name, false)); if (l.end) { w.info('lsct', () => w.u32(3)); return; } w.info('lyid', () => w.u32(l.id)); if (l.fill < 100) w.info('iOpa', () => { w.u8(Math.round(l.fill * 2.55)); w.u8(0); w.u16(0); }); if (l.locked || l.lockAlpha) w.info('lspf', () => w.u32(l.locked ? 7 : 1));
            if (l.kind === 'group') w.info('lsct', () => { w.u32(l.open ? 1 : 2); w.str('8BIM' + key); }); if (adj) w.info(adj[0], () => adj[1](w, Adjust.defaults(l.adj.key, l.adj.params)));
            if (l.gen?.type === 'solid') w.info('SoCo', () => { w.u32(16); putDesc(w, 'null', { 'Clr ': rgb(Tools.hex6(l.gen.color)) }); }); if (Layers.hasStyles(l)) { if (l.styles.pattern.on) lost.add('superposición de motivo'); w.info('lfx2', () => { w.u32(0); w.u32(16); putDesc(w, 'null', styleDesc(l.styles)); }); }
          });
        });
        body.forEach(ch => ch.forEach(([, p]) => { w.u16(p ? 1 : 0); if (p) { p.len.forEach(n => w.u16(n)); p.data.forEach(d => w.bytes(d)); } })); if (w.p % 2) w.u8(0);
      }, 2); w.u32(0);
    });
    const f = Canvas.flattenedImageData().data, planes = [0, 1, 2, 3].map(c => split(f, c)); alphas.forEach(a => planes.push(split(a.canvas.getContext('2d').getImageData(0, 0, W, H).data, 0)));
    for (let i = 0; i < W * H; i++) { const a = f[i * 4 + 3] / 255; if (a < 1) for (let c = 0; c < 3; c++) planes[c][i] = planes[c][i] * a + 255 * (1 - a); }
    const pk = planes.map(p => packed(p, W, H)); w.u16(1); pk.forEach(p => p.len.forEach(n => w.u16(n))); pk.forEach(p => p.data.forEach(d => w.bytes(d)));
    return { blob: new Blob([w.done], { type: 'image/vnd.adobe.photoshop' }), lost: [...lost] };
  }
  return { read, write };
})();

// ─── Otros formatos: TIFF, BMP, PDF y ZIP ──────────────────────────────────
const Formats = (() => {
  const le = (n, size) => { const v = new DataView(new ArrayBuffer(n)); let p = 0; return { v, u8: x => { v.setUint8(p, x); p++; }, u16: x => { v.setUint16(p, x, true); p += 2; }, u32: x => { v.setUint32(p, x, true); p += 4; }, get p() { return p; }, set p(q) { p = q; }, size }; };
  function bmp(c) { const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data, row = Math.ceil(w * 3 / 4) * 4, o = le(54 + row * h); o.u8(66); o.u8(77); o.u32(54 + row * h); o.u32(0); o.u32(54); o.u32(40); o.u32(w); o.u32(h); o.u16(1); o.u16(24); o.u32(0); o.u32(row * h); o.u32(2835); o.u32(2835); o.u32(0); o.u32(0); const b = new Uint8Array(o.v.buffer); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, a = d[i + 3] / 255, p = 54 + y * row + x * 3; for (let k = 0; k < 3; k++) b[p + k] = d[i + 2 - k] * a + 255 * (1 - a); } return new Blob([b], { type: 'image/bmp' }); }
  function tiff(c) {
    const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data, tags = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, 4, 0], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, 0], [277, 3, 1, 4], [278, 4, 1, h], [279, 4, 1, d.length], [338, 3, 1, 2]], dir = 8, extra = dir + 2 + tags.length * 12 + 4, data = extra + 8, o = le(data); tags[2][3] = extra; tags[5][3] = data;
    o.u16(0x4949); o.u16(42); o.u32(dir); o.u16(tags.length); tags.forEach(([t, k, n, v]) => { o.u16(t); o.u16(k); o.u32(n); o.u32(v); }); o.u32(0); for (let i = 0; i < 4; i++) o.u16(8); return new Blob([o.v.buffer, d], { type: 'image/tiff' });
  }
  function lzw(src) { const out = []; let bits = 9, p = 0, dict, prev = null; const reset = () => { dict = Array.from({ length: 258 }, (_, i) => [i]); bits = 9; prev = null; }, next = () => { let v = 0; for (let i = 0; i < bits; i++, p++) v = v << 1 | (src[p >> 3] >> (7 - (p & 7)) & 1); return v; }; reset(); while ((p + bits) >> 3 <= src.length) { const k = next(); if (k === 257) break; if (k === 256) { reset(); continue; } let e; if (k < dict.length) e = dict[k]; else if (prev) e = [...prev, prev[0]]; else break; for (const v of e) out.push(v); if (prev) dict.push([...prev, e[0]]); prev = e; if (dict.length >= (1 << bits) - 1 && bits < 12) bits++; } return Uint8Array.from(out); }
  async function readTiff(buf) {
    const v = new DataView(buf), L = v.getUint16(0) === 0x4949; if (!L && v.getUint16(0) !== 0x4d4d) throw new Error('TIFF'); const at = v.getUint32(4, L), n = v.getUint16(at, L), T = {};
    for (let i = 0; i < n; i++) { const p = at + 2 + i * 12, t = v.getUint16(p, L), k = v.getUint16(p + 2, L), c = v.getUint32(p + 4, L), sz = { 1: 1, 2: 1, 3: 2, 4: 4 }[k]; if (!sz) continue; const q = c * sz > 4 ? v.getUint32(p + 8, L) : p + 8; T[t] = Array.from({ length: Math.min(c, 1e6) }, (_, j) => sz === 1 ? v.getUint8(q + j) : sz === 2 ? v.getUint16(q + j * 2, L) : v.getUint32(q + j * 4, L)); }
    const w = T[256][0], h = T[257][0], comp = T[259]?.[0] || 1, ph = T[262]?.[0] ?? 2, bps = T[258]?.[0] || 1, spp = T[277]?.[0] || 1, rps = T[278]?.[0] || h, pred = T[317]?.[0] || 1; if (T[322] || (bps !== 8 && bps !== 16) || (T[284]?.[0] || 1) !== 1) throw new Error('Variante de TIFF no compatible');
    const im = new ImageData(w, h), B = bps / 8, row = w * spp * B; let y0 = 0;
    for (let s = 0; s < T[273].length; s++) {
      let d = new Uint8Array(buf, T[273][s], T[279][s]); if (comp === 5) d = lzw(d); else if (comp === 8 || comp === 32946) d = new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); else if (comp === 32773) { const o = []; for (let i = 0; i < d.length;) { const k = d[i++]; if (k < 128) for (let j = 0; j <= k; j++) o.push(d[i++]); else if (k > 128) { for (let j = 0; j < 257 - k; j++) o.push(d[i]); i++; } } d = Uint8Array.from(o); } else if (comp !== 1) throw new Error('Compresión TIFF no compatible');
      if (pred === 2 && B === 1) { d = d.slice(); for (let y = 0; y * row < d.length; y++) for (let x = spp; x < row; x++) d[y * row + x] += d[y * row + x - spp]; }
      for (let y = 0; y < rps && y0 + y < h; y++) for (let x = 0; x < w; x++) { const q = y * row + x * spp * B, o = ((y0 + y) * w + x) * 4, g = k => d[q + k * B + (B === 2 && L ? 1 : 0)]; if (ph === 2) { im.data[o] = g(0); im.data[o + 1] = g(1); im.data[o + 2] = g(2); im.data[o + 3] = spp > 3 ? g(3) : 255; } else if (ph === 5) { const k = 1 - g(3) / 255; for (let c = 0; c < 3; c++) im.data[o + c] = (255 - g(c)) * k; im.data[o + 3] = 255; } else if (ph === 3) { const c = g(0), N = T[320].length / 3; for (let k = 0; k < 3; k++) im.data[o + k] = T[320][c + k * N] >> 8; im.data[o + 3] = 255; } else { const c = ph ? g(0) : 255 - g(0); im.data[o] = im.data[o + 1] = im.data[o + 2] = c; im.data[o + 3] = spp > 1 ? g(1) : 255; } }
      y0 += rps;
    }
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(im, 0, 0); return c;
  }
  async function pdf(c, q = 0.92) {
    const f = document.createElement('canvas'); f.width = c.width; f.height = c.height; const x = f.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, f.width, f.height); x.drawImage(c, 0, 0); const jpg = new Uint8Array(await (await new Promise(r => f.toBlob(r, 'image/jpeg', q))).arrayBuffer()), parts = [], off = [0]; let len = 0; const W = +(c.width * 0.75).toFixed(2), H = +(c.height * 0.75).toFixed(2), enc = new TextEncoder();
    const add = s => { const b = typeof s === 'string' ? enc.encode(s) : s; parts.push(b); len += b.length; }, obj = (n, s, st) => { off[n] = len; add(`${n} 0 obj\n${s}\n`); if (st) { add('stream\n'); add(st); add('\nendstream\n'); } add('endobj\n'); }, cs = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
    add('%PDF-1.4\n'); obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'); obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /XObject << /I 5 0 R >> >> >>`); obj(4, `<< /Length ${cs.length} >>`, cs); obj(5, `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
    const at = len; add(`xref\n0 6\n0000000000 65535 f \n${off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${at}\n%%EOF`); return new Blob(parts, { type: 'application/pdf' });
  }
  const TBL = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = TBL[(c ^ b[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
  // files: [{ name, data: Uint8Array }]
  function zip(files) { const parts = [], cen = []; let at = 0, cl = 0; files.forEach(f => { const n = new TextEncoder().encode(f.name), c = crc(f.data), h = le(30 + n.length), e = le(46 + n.length), common = o => { o.u16(20); o.u16(0x800); o.u16(0); o.u16(0); o.u16(33); o.u32(c); o.u32(f.data.length); o.u32(f.data.length); o.u16(n.length); o.u16(0); }; h.u32(0x04034b50); common(h); new Uint8Array(h.v.buffer).set(n, 30); e.u32(0x02014b50); e.u16(20); common(e); e.u16(0); e.u16(0); e.u16(0); e.u32(0); e.u32(at); new Uint8Array(e.v.buffer).set(n, 46); parts.push(h.v.buffer, f.data); at += 30 + n.length + f.data.length; cen.push(e.v.buffer); cl += 46 + n.length; }); const z = le(22); z.u32(0x06054b50); z.u16(0); z.u16(0); z.u16(files.length); z.u16(files.length); z.u32(cl); z.u32(at); z.u16(0); return new Blob([...parts, ...cen, z.v.buffer], { type: 'application/zip' }); }
  return { bmp, tiff, readTiff, pdf, zip };
})();
