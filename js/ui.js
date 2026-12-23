// ─── UI Controller ─────────────────────────────────────────────────────────

const UI = (() => {

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const isMac = /Mac/.test(navigator.platform);
  const kbd = s => s ? `<kbd>${s.replace(/Ctrl/g, isMac ? '⌘' : 'Ctrl').replace(/Alt/g, isMac ? '⌥' : 'Alt')}</kbd>` : '';

  // ── Iconos (trazos de 24×24) ──────────────────────────────────────────────
  const I = {
    move: '<path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"/>',
    marquee: '<rect x="4" y="5" width="16" height="14" stroke-dasharray="3 2.4"/>',
    ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="6.5" stroke-dasharray="3 2.4"/>',
    lasso: '<path d="M5 10c0-3.5 3.2-6 7.5-6S20 6.5 20 9.5 16.5 15 12 15c-2 0-3.6-.5-4.6-1.3"/><path d="M7.4 13.7c-1.5 1.2-1.4 3.6.2 4.3 1 .4 1.4 1.4 1 2.5"/>',
    polylasso: '<path d="M4 9l6-5 9 4-2 8-7 1-4-3z" stroke-dasharray="3 2"/><circle cx="4" cy="9" r="1.2" fill="currentColor"/><circle cx="19" cy="8" r="1.2" fill="currentColor"/>',
    wand: '<path d="M4 20L15 9M14 4v3M19 9h-3M17.5 5.5l-1.8 1.8M11 6.5L12.5 8M17.5 12.5L16 11"/>',
    crop: '<path d="M6 2v16h16M2 6h16v16"/>',
    eyedropper: '<path d="M19.4 4.6a2.8 2.8 0 00-4 0L13 7l-1-1-1.5 1.5 1 1L5 15v4h4l6.5-6.5 1 1L18 12l-1-1 2.4-2.4a2.8 2.8 0 000-4z"/>',
    clone: '<path d="M9 13V9a3 3 0 016 0v4M6 13h12v3H6zM5 19h14"/>',
    brush: '<path d="M14 4l6 6-8.5 8.5c-1 1-2.2 1.5-3.5 1.5H4v-4c0-1.3.5-2.5 1.5-3.5z"/><path d="M12 6l6 6"/>',
    pencil: '<path d="M16 3l5 5L8 21H3v-5z"/><path d="M13 6l5 5"/>',
    eraser: '<path d="M8 20h12M5.5 15.5L15 6l5 5-7.5 7.5H8.5z"/><path d="M10.5 10.5l5 5"/>',
    gradient: '<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M8 4v16M12 4v16M16 4v16" opacity=".45"/>',
    fill: '<path d="M5 12l6.5-6.5L18 12l-6.5 6.5z"/><path d="M9 3.5l2.5 2M5 12h13"/><path d="M20 15s-2 2.2-2 3.4a2 2 0 004 0C22 17.2 20 15 20 15z" fill="currentColor"/>',
    blur: '<path d="M12 3s6 6.4 6 11a6 6 0 01-12 0c0-4.6 6-11 6-11z"/>',
    sharpen: '<path d="M12 3l6 17H6z"/>',
    smudge: '<path d="M8 21V11a2 2 0 014 0V9a2 2 0 014 0v2a2 2 0 014 0v4a6 6 0 01-6 6z"/><path d="M8 13l-2-2a2 2 0 00-3 2.6L6 18"/>',
    dodge: '<circle cx="9" cy="9" r="5"/><path d="M12.5 12.5L20 20"/>',
    burn: '<path d="M7 13c-1.5-3 0-6.5 3.5-7 0 2 1.5 3 3 3 2.5 0 4.5 2 4.5 4.5A5 5 0 018 15"/><path d="M8 15l-4 5"/>',
    sponge: '<rect x="4" y="7" width="16" height="11" rx="3"/><circle cx="9" cy="11" r="1"/><circle cx="14" cy="13" r="1.3"/><circle cx="16.5" cy="10" r=".8"/>',
    text: '<path d="M5 5h14M12 5v15M9 20h6"/>',
    shape: '<rect x="3.5" y="3.5" width="10" height="10" rx="1"/><circle cx="15.5" cy="15.5" r="5"/>',
    hand: '<path d="M8 12V6.5a1.5 1.5 0 013 0V11m0-5.5V4.5a1.5 1.5 0 013 0V11m0-4.5a1.5 1.5 0 013 0V12m0-2.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-2.2a6 6 0 01-4.6-2.2L4.6 16a1.5 1.5 0 012.3-2L8 15"/>',
    zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M8 10.5h5M10.5 8v5"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', dup: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', mask: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="12" cy="12" r="4.5" fill="currentColor" opacity=".55"/>',
    fx: '<path d="M10 4H7.5A2.5 2.5 0 005 6.5V20M3 11h6M13 10l7 9M20 10l-7 9"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    alpha: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 12h16M12 4v16" opacity=".5"/><rect x="4" y="4" width="8" height="8" fill="currentColor" opacity=".45"/><rect x="12" y="12" width="8" height="8" fill="currentColor" opacity=".45"/>',
    merge: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    fliph: '<path d="M12 3v18M9 7L4 12l5 5zM15 7l5 5-5 5z"/>', flipv: '<path d="M3 12h18M7 9l5-5 5 5zM7 15l5 5 5-5z"/>',
    sel_new: '<rect x="5" y="5" width="14" height="14" rx="1"/>', sel_add: '<rect x="3" y="3" width="11" height="11" rx="1"/><rect x="10" y="10" width="11" height="11" rx="1" fill="currentColor" opacity=".5"/>',
    sel_sub: '<rect x="3" y="3" width="13" height="13" rx="1" fill="currentColor" opacity=".5"/><rect x="10" y="10" width="11" height="11" rx="1" fill="var(--bg-toolbar)"/>', sel_int: '<rect x="3" y="3" width="12" height="12" rx="1"/><rect x="9" y="9" width="12" height="12" rx="1"/><rect x="9" y="9" width="6" height="6" fill="currentColor"/>',
    al_l: '<path d="M4 3v18M8 7h12v4H8zM8 14h7v4H8z"/>', al_c: '<path d="M12 3v18M6 7h12v4H6zM8 14h8v4H8z"/>', al_r: '<path d="M20 3v18M4 7h12v4H4zM9 14h7v4H9z"/>',
    al_t: '<path d="M3 4h18M7 8v12h4V8zM14 8v7h4V8z"/>', al_m: '<path d="M3 12h18M7 6v12h4V6zM14 8v8h4V8z"/>', al_b: '<path d="M3 20h18M7 4v12h4V4zM14 9v7h4V9z"/>',
    g_linear: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M7 5v14M11 5v14M15 5v14" opacity=".4"/>', g_radial: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6" opacity=".45"/>',
    g_angle: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M12 12l6-5M12 12h7" /><circle cx="12" cy="12" r="1.3" fill="currentColor"/>', g_reflected: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M12 5v14M8 5v14M16 5v14" opacity=".4"/>',
    g_diamond: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M12 7l5 5-5 5-5-5z"/>',
    row: '<path d="M3 12h18" stroke-dasharray="3 2.4"/><path d="M4 7h16M4 17h16" opacity=".35"/>', col: '<path d="M12 3v18" stroke-dasharray="3 2.4"/><path d="M7 4v16M17 4v16" opacity=".35"/>',
    maglasso: '<path d="M5 9l5-5 9 4-2 7"/><path d="M8 13v4a4 4 0 008 0v-4M8 15.5h3M13 15.5h3"/>', quick: '<path d="M14 4l6 6-7 7H7v-6z"/><path d="M3 21c2-3 4-1 6-3" stroke-dasharray="2 2"/>',
    object: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><circle cx="12" cy="12" r="3.6"/>', pcrop: '<path d="M6 4l13 3-2 13-12-3z"/><path d="M11.5 5.5l-1 13M5.5 10.5l12.5 3" opacity=".45"/>',
    ruler: '<path d="M3 16L16 3l5 5L8 21z"/><path d="M7 12l2 2M10 9l3 3M13 6l2 2"/>', heal: '<rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M12 9.5v5M9.5 12h5"/>',
    spot: '<rect x="4" y="9.5" width="18" height="6.5" rx="3.2" transform="rotate(-45 13 13)"/><circle cx="6" cy="6" r="3.5" stroke-dasharray="2 2"/>', patch: '<path d="M4 9c0-4 6-6 10-4s7 6 4 10-9 5-12 2-2-5-2-8z" stroke-dasharray="3 2"/><path d="M9 12h6M12 9v6"/>',
    camove: '<path d="M4 7c3-4 8-3 9 0s-2 6-5 5-5-3-4-5z" stroke-dasharray="2 2"/><path d="M12 17h9M18 14l3 3-3 3"/>', redeye: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.8" fill="#ff5a5a" stroke="none"/>',
    replace: '<path d="M13 4l7 7-7 7H8v-5z"/><path d="M3 9a5 5 0 015-5M3 9l-1.5-2M3 9l2.3-1.2"/>', mixer: '<path d="M14 4l6 6-8 8H8v-4z"/><path d="M4 21c0-2 2-4 2-4s2 2 2 4a2 2 0 01-4 0z"/>',
    history: '<path d="M4 12a8 8 0 108-8 8 8 0 00-6 2.7L4 9"/><path d="M4 4v5h5M12 8v4l3 2"/>', patstamp: '<path d="M9 12V8a3 3 0 016 0v4M6 12h12v3H6z"/><path d="M5 19h2M9 19h2M13 19h2M17 19h2" stroke-width="2.2"/>',
    bgeraser: '<path d="M6 15L15 6l5 5-8 8H8z"/><path d="M3 5h6M6 2v6"/>', mageraser: '<path d="M6 15L15 6l5 5-8 8H8z"/><path d="M5 3v4M3 5h4M9 3.5l-1 1"/>',
    pen: '<path d="M12 3l5 9-3 7h-4l-3-7z"/><path d="M12 3v9M9 22h6"/><circle cx="12" cy="13" r="1.3"/>', freepen: '<path d="M14 3l5 8-3 6h-4l-3-6z"/><path d="M3 20c2-3 4 2 6-1"/>', convert: '<path d="M5 19L12 5l7 14"/><circle cx="12" cy="5" r="1.5" fill="currentColor"/>',
    direct: '<path d="M7 3l11 10h-6l-3 6z"/>', pathselect: '<path d="M7 3l11 10h-6l-3 6z" fill="currentColor"/>', vtext: '<path d="M7 4h10M12 4v14M9 15l3 3 3-3"/>',
    folder: '<path d="M3 6h6l2 2h10v11H3z"/>', smart: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M13 20v-7h7"/>', adj: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 010 16z" fill="currentColor"/>', link: '<path d="M10 14l4-4M9 8l2-2a3.5 3.5 0 015 5l-2 2M15 16l-2 2a3.5 3.5 0 01-5-5l2-2"/>',
    pathi: '<path d="M4 18C6 6 18 18 20 6"/><rect x="2.5" y="16.5" width="3" height="3"/><rect x="18.5" y="4.5" width="3" height="3"/>', quickmask: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><circle cx="12" cy="12" r="4" stroke-dasharray="2 2"/>',
    chev: '<path d="M9 6l6 6-6 6"/>', chevd: '<path d="M6 9l6 6 6-6"/>', play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>', rec: '<circle cx="12" cy="12" r="6" fill="currentColor"/>', stop: '<rect x="6" y="6" width="12" height="12" fill="currentColor"/>', dh: '<path d="M4 4v16M20 4v16M9 8h6v8H9z"/>', dv: '<path d="M4 4h16M4 20h16M8 9h8v6H8z"/>', al_j: '<path d="M4 6h16M4 10h16M4 14h16M4 18h10"/>', sel2: '<circle cx="12" cy="12" r="8" stroke-dasharray="3 2.4"/>',
  };
  const svg = (k, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${I[k] || ''}</svg>`;

  // ── Herramientas y grupos ─────────────────────────────────────────────────
  const TOOLS = {
    move: ['Mover', 'V'], marquee: ['Marco rectangular', 'M'], ellipse: ['Marco elíptico', 'M'], row: ['Marco fila única', ''], col: ['Marco columna única', ''],
    lasso: ['Lazo', 'L'], polylasso: ['Lazo poligonal', 'L'], maglasso: ['Lazo magnético', 'L'], object: ['Selección de objetos', 'W'], quick: ['Selección rápida', 'W'], wand: ['Varita mágica', 'W'],
    crop: ['Recortar', 'C'], pcrop: ['Recorte con perspectiva', 'C'], eyedropper: ['Cuentagotas', 'I'], ruler: ['Regla', 'I'],
    spot: ['Pincel corrector puntual', 'J'], heal: ['Pincel corrector', 'J'], patch: ['Parche', 'J'], camove: ['Movimiento según contenido', 'J'], redeye: ['Pincel de ojos rojos', 'J'],
    brush: ['Pincel', 'B'], pencil: ['Lápiz', 'B'], replace: ['Sustitución de color', 'B'], mixer: ['Pincel mezclador', 'B'], clone: ['Tampón de clonar', 'S'], patstamp: ['Tampón de motivo', 'S'], history: ['Pincel de historia', 'Y'],
    eraser: ['Borrador', 'E'], bgeraser: ['Borrador de fondos', 'E'], mageraser: ['Borrador mágico', 'E'], gradient: ['Degradado', 'G'], fill: ['Bote de pintura', 'G'],
    blur: ['Desenfocar', 'R'], sharpen: ['Enfocar', 'R'], smudge: ['Dedo', 'R'], dodge: ['Sobreexponer', 'O'], burn: ['Subexponer', 'O'], sponge: ['Esponja', 'O'],
    pen: ['Pluma', 'P'], freepen: ['Pluma de forma libre', 'P'], convert: ['Convertir punto de ancla', ''], text: ['Texto horizontal', 'T'], vtext: ['Texto vertical', 'T'], pathselect: ['Selección de trazado', 'A'], direct: ['Selección directa', 'A'],
    shape: ['Forma', 'U'], hand: ['Mano', 'H'], zoom: ['Zoom', 'Z'],
  };
  const GROUPS = [['move'], ['marquee', 'ellipse', 'row', 'col'], ['lasso', 'polylasso', 'maglasso'], ['object', 'quick', 'wand'], ['crop', 'pcrop'], ['eyedropper', 'ruler'], ['spot', 'heal', 'patch', 'camove', 'redeye'], ['brush', 'pencil', 'replace', 'mixer'], ['clone', 'patstamp'], ['history'], ['eraser', 'bgeraser', 'mageraser'], ['gradient', 'fill'], ['blur', 'sharpen', 'smudge'], ['dodge', 'burn', 'sponge'], ['pen', 'freepen', 'convert'], ['text', 'vtext'], ['pathselect', 'direct'], ['shape'], ['hand'], ['zoom']];
  const groupCurrent = GROUPS.map(g => g[0]);
  const cursorMap = { move: 'default', text: 'text', vtext: 'text', hand: 'grab', zoom: 'zoom-in', pathselect: 'default', direct: 'default' };

  function initToolbar() {
    const tb = $('toolbar-tools');
    tb.innerHTML = GROUPS.map((g, gi) => `<div class="tool-slot" data-group="${gi}">
      <button class="tool-btn${gi === 0 ? ' active' : ''}" data-tool="${g[0]}" title="${TOOLS[g[0]][0]} (${TOOLS[g[0]][1]})">${svg(g[0])}${g.length > 1 ? '<i class="corner"></i>' : ''}</button>
      ${g.length > 1 ? `<div class="flyout">${g.map(t => `<button data-fly="${t}" data-g="${gi}">${svg(t)}<span>${TOOLS[t][0]}</span><kbd>${TOOLS[t][1]}</kbd></button>`).join('')}</div>` : ''}
    </div>`).join('');
    tb.addEventListener('click', e => {
      const fly = e.target.closest('[data-fly]');
      if (fly) { activateTool(fly.dataset.fly); closeFlyouts(); return; }
      const b = e.target.closest('.tool-btn'); if (b) activateTool(b.dataset.tool);
    });
    tb.addEventListener('contextmenu', e => { const s = e.target.closest('.tool-slot'); if (s && s.querySelector('.flyout')) { e.preventDefault(); closeFlyouts(); s.classList.add('open'); } });
    let press;
    tb.addEventListener('pointerdown', e => { const s = e.target.closest('.tool-slot'); if (s && s.querySelector('.flyout') && !e.target.closest('.flyout')) press = setTimeout(() => { closeFlyouts(); s.classList.add('open'); }, 350); });
    tb.addEventListener('pointerup', () => clearTimeout(press));
    document.addEventListener('pointerdown', e => { if (!e.target.closest('.tool-slot')) closeFlyouts(); });

    // colores
    $('swap-colors').addEventListener('click', () => ColorWheel.swapColors());
    $('default-colors').addEventListener('click', () => ColorWheel.resetColors());
    $('quick-mask').innerHTML = svg('quickmask'); $('quick-mask').addEventListener('click', () => handleAction('quickMask'));
  }
  function closeFlyouts() { document.querySelectorAll('.tool-slot.open').forEach(s => s.classList.remove('open')); }
  function activateTool(name) {
    const gi = GROUPS.findIndex(g => g.includes(name));
    groupCurrent[gi] = name;
    const slot = document.querySelector(`.tool-slot[data-group="${gi}"] .tool-btn`);
    if (slot) { slot.dataset.tool = name; slot.innerHTML = svg(name) + (GROUPS[gi].length > 1 ? '<i class="corner"></i>' : ''); slot.title = `${TOOLS[name][0]} (${TOOLS[name][1]})`; }
    document.querySelectorAll('.tool-btn').forEach(b => b.classList.toggle('active', b.dataset.tool === name));
    Tools.setTool(name);
  }
  function cycleTool(letter, shift) {
    const candidates = Object.keys(TOOLS).filter(t => TOOLS[t][1] === letter);
    if (!candidates.length) return;
    const gi = GROUPS.findIndex(g => g.includes(candidates[0]));
    const cur = Tools.getTool();
    if (shift && GROUPS[gi].includes(cur)) { const g = GROUPS[gi].filter(t => TOOLS[t][1] === letter); activateTool(g[(g.indexOf(cur) + 1) % g.length]); }
    else activateTool(GROUPS[gi].includes(cur) ? cur : groupCurrent[gi]);
  }

  // ── Menús ─────────────────────────────────────────────────────────────────
  const SEP = '-';
  const adjItems = (pre, keys) => keys.map(k => [Adjust.defOf(k).title + '…', pre + k]);
  const MENUS = () => [
    ['Archivo', [
      ['Nuevo…', 'new', 'Ctrl+N'], ['Abrir… (PSD, imagen, .cpj)', 'open', 'Ctrl+O'], ['Colocar como objeto inteligente…', 'place', 'Ctrl+Shift+P'], ['Cargar archivos en pila…', 'stack'], ['Duplicar documento', 'dupDoc'], ['Cerrar', 'closeDoc', 'Ctrl+Shift+W'], SEP,
      ['Guardar proyecto (.cpj)', 'saveProject', 'Ctrl+S'], ['Guardar como Photoshop (.psd)', 'savePSD', 'Ctrl+Shift+S'], SEP,
      ['Exportar', [['Exportar como…', 'exportAs', 'Ctrl+Shift+Alt+W'], ['Exportación rápida PNG', 'exportPNG'], SEP, ['Capas en archivos (.zip)', 'exportLayers'], ['Capa seleccionada como PNG', 'exportLayer'], ['Trazados a SVG', 'exportSVG']]],
      ['Automatizar', [['Lote…', 'batch'], ['Hoja de contactos…', 'contactSheet']]], SEP,
      ['Imprimir…', 'print', 'Ctrl+P'],
    ]],
    ['Edición', [
      ['Deshacer', 'undo', 'Ctrl+Z'], ['Rehacer', 'redo', 'Ctrl+Shift+Z'], ['Transición…', 'fade', 'Ctrl+Shift+F'], SEP,
      ['Cortar', 'cut', 'Ctrl+X'], ['Copiar', 'copy', 'Ctrl+C'], ['Copiar combinado', 'copyMerged', 'Ctrl+Shift+C'], ['Pegar', 'paste', 'Ctrl+V'],
      ['Pegado especial', [['En el mismo sitio', 'pasteInPlace', 'Ctrl+Shift+V'], ['Dentro de la selección', 'pasteInto']]], ['Borrar', 'delete', 'Supr'], ['Buscar y reemplazar texto…', 'findText'], SEP,
      ['Rellenar…', 'fillDialog', 'Shift+F5'], ['Contornear…', 'strokeDialog'], ['Rellenar según contenido', 'contentFill'], SEP,
      ['Escala según contenido…', 'contentScale'], ['Deformación de posición libre', 'tf:puppet'], ['Transformación libre', 'freeTransform', 'Ctrl+T'],
      ['Transformar', [['Otra vez', 'transformAgain', 'Ctrl+Shift+T'], SEP, ['Sesgar', 'tf:quad:skew'], ['Distorsionar', 'tf:quad:distort'], ['Perspectiva', 'tf:quad:perspective'], ['Deformar', 'tf:warp'], SEP, ['Rotar 180°', 'tRot180'], ['Rotar 90° horario', 'tRot90'], ['Rotar 90° antihorario', 'tRot-90'], SEP, ['Voltear horizontal', 'tFlipH'], ['Voltear vertical', 'tFlipV']]], SEP,
      ['Definir pincel…', 'defineBrush'], ['Definir motivo…', 'definePattern'],
    ]],
    ['Imagen', [
      ['Ajustes', [
        ['Brillo/Contraste…', 'adj:brightnessContrast'], ['Niveles…', 'adj:levels', 'Ctrl+L'], ['Curvas…', 'adj:curves', 'Ctrl+M'], ['Exposición…', 'adj:exposure'], SEP,
        ['Intensidad…', 'adj:vibrance'], ['Tono/Saturación…', 'adj:hueSat', 'Ctrl+U'], ['Equilibrio de color…', 'adj:colorBalance', 'Ctrl+B'], ['Blanco y negro…', 'adj:blackWhite', 'Ctrl+Alt+Shift+B'], ['Filtro de fotografía…', 'adj:photoFilter'], ['Mezclador de canales…', 'adj:channelMixer'], ['Consulta de colores (LUT)…', 'adj:colorLookup'], SEP,
        ['Invertir', 'ins:invert', 'Ctrl+I'], ['Posterizar…', 'adj:posterize'], ['Umbral…', 'adj:threshold'], ['Mapa de degradado…', 'adj:gradientMap'], ['Corrección selectiva…', 'adj:selectiveColor'], SEP,
        ['Sombras/Iluminaciones…', 'adj:shadowsHighlights'], ['Tonos HDR…', 'adj:hdr'], ['Desaturar', 'ins:desaturate', 'Ctrl+Shift+U'], ['Igualar color…', 'adj:matchColor'], ['Reemplazar color…', 'adj:replaceColor'], ['Ecualizar', 'ins:equalize'],
      ]],
      SEP, ['Tono automático', 'ins:autoTone', 'Ctrl+Shift+L'], ['Contraste automático', 'ins:autoContrast', 'Ctrl+Alt+Shift+L'], ['Color automático', 'ins:autoColor', 'Ctrl+Shift+B'], SEP,
      ['Tamaño de imagen…', 'imageSize', 'Ctrl+Alt+I'], ['Tamaño de lienzo…', 'canvasSize', 'Ctrl+Alt+C'],
      ['Rotación de imagen', [['180°', 'rot180'], ['90° horario', 'rot90'], ['90° antihorario', 'rot-90'], ['Arbitraria…', 'rotArb'], ['Enderezar con la regla', 'straighten'], SEP, ['Voltear lienzo horizontal', 'flipCanvasH'], ['Voltear lienzo vertical', 'flipCanvasV']]],
      ['Recortar', 'cropSel'], ['Cortar (transparencia)', 'trim'], SEP, ['Aplicar imagen…', 'applyImage'], ['Cálculos…', 'calculations'],
    ]],
    ['Capa', [
      ['Nueva', [['Capa', 'newLayer', 'Ctrl+Shift+N'], ['Grupo a partir de capas', 'group', 'Ctrl+G'], SEP, ['Capa vía copiar', 'viaCopy', 'Ctrl+J'], ['Capa vía cortar', 'viaCut', 'Ctrl+Shift+J']]], ['Duplicar capa', 'dupLayer'], ['Eliminar capa', 'delLayer'], SEP,
      ['Estilo de capa', [['Opciones de fusión y efectos…', 'layerStyle'], SEP, ['Copiar estilo de capa', 'copyStyle'], ['Pegar estilo de capa', 'pasteStyle'], ['Borrar estilo de capa', 'clearStyle']]],
      ['Nueva capa de relleno', [['Color sólido…', 'gen:solid'], ['Degradado…', 'gen:gradient'], ['Motivo…', 'gen:pattern']]],
      ['Nueva capa de ajuste', adjItems('newadj:', Adjust.LAYERS)],
      ['Editar contenido de la capa…', 'editLayer'], SEP,
      ['Máscara de capa', [['Mostrar todo', 'maskReveal'], ['Ocultar todo', 'maskHide'], ['Mostrar selección', 'maskSel'], ['Ocultar selección', 'maskSelHide'], SEP, ['Activar/desactivar', 'maskToggle'], ['Enlazar/desenlazar', 'maskLink'], ['Cargar como selección', 'maskToSel'], ['Aplicar', 'maskApply'], ['Eliminar', 'maskDelete']]],
      ['Crear máscara de recorte', 'clip', 'Ctrl+Alt+G'],
      ['Objetos inteligentes', [['Convertir en objeto inteligente', 'toSmart'], ['Reemplazar contenido…', 'smartReplace'], ['Exportar contenido', 'smartExport'], ['Restaurar tamaño original', 'smartReset']]],
      ['Rasterizar', 'rasterize'], SEP,
      ['Agrupar capas', 'group', 'Ctrl+G'], ['Desagrupar capas', 'ungroup', 'Ctrl+Shift+G'], ['Enlazar capas', 'linkLayers'],
      ['Organizar', [['Traer al frente', 'arr:front', 'Ctrl+Shift+]'], ['Hacia delante', 'arr:up', 'Ctrl+]'], ['Hacia atrás', 'arr:down', 'Ctrl+['], ['Enviar detrás', 'arr:back', 'Ctrl+Shift+['], ['Invertir orden', 'arrReverse']]],
      ['Alinear', [['Bordes izquierdos', 'al:l'], ['Centros horizontales', 'al:c'], ['Bordes derechos', 'al:r'], SEP, ['Bordes superiores', 'al:t'], ['Centros verticales', 'al:m'], ['Bordes inferiores', 'al:b']]], ['Distribuir', [['Horizontalmente', 'al:dh'], ['Verticalmente', 'al:dv']]],
      ['Bloquear', [['Bloquear todo', 'lockAll'], ['Bloquear transparencia', 'lockAlpha', '/']]], SEP,
      ['Combinar hacia abajo / selección', 'mergeDown', 'Ctrl+E'], ['Combinar visibles', 'mergeVisible', 'Ctrl+Shift+E'], ['Sellar visibles', 'stampVisible', 'Ctrl+Alt+Shift+E'], ['Acoplar imagen', 'flatten'],
    ]],
    ['Texto', [
      ['Deformar texto…', 'warpText'], ['Texto horizontal / vertical', 'textOrient'], ['Texto en el trazado activo', 'textOnPath'], SEP,
      ['Crear trazado de trabajo', 'textToPath'], ['Convertir en forma', 'textToShape'], ['Rasterizar texto', 'rasterize'], SEP, ['Pegar Lorem Ipsum', 'lorem'], ['Panel Carácter y párrafo', 'panel:props'],
    ]],
    ['Selección', [
      ['Todo', 'selAll', 'Ctrl+A'], ['Deseleccionar', 'deselect', 'Ctrl+D'], ['Volver a seleccionar', 'reselect', 'Ctrl+Shift+D'], ['Invertir', 'selInvert', 'Ctrl+Shift+I'], SEP,
      ['Sujeto', 'subject'], ['Gama de colores…', 'colorRange'], ['Similar', 'similar'], ['Cargar desde transparencia de capa', 'selFromLayer'], ['Seleccionar y aplicar máscara…', 'refine', 'Ctrl+Alt+R'], SEP,
      ['Modificar', [['Borde…', 'mod:border'], ['Suavizar…', 'mod:smooth'], ['Expandir…', 'mod:expand'], ['Contraer…', 'mod:contract'], ['Calar…', 'mod:feather', 'Shift+F6']]],
      ['Transformar selección', 'tfSel'], ['Editar en máscara rápida', 'quickMask', 'Q'], SEP, ['Cargar selección…', 'loadSel'], ['Guardar selección…', 'saveSel'], ['Crear trazado', 'selToPath'],
    ]],
    ['Filtro', [
      ['Último filtro', 'repeatFilter', 'Ctrl+Alt+F'], ['Convertir para filtros inteligentes', 'toSmart'], SEP, ['Galería de filtros…', 'gallery'], ['Filtro de Camera Raw…', 'adj:cameraRaw', 'Ctrl+Shift+A'], ['Corrección de lente…', 'adj:lensCorrection'], ['Licuar…', 'liquify', 'Ctrl+Shift+X'], SEP,
      ['Desenfocar', [['Promedio', 'ins:average'], ...adjItems('adj:', ['gaussianBlur', 'boxBlur', 'motionBlur', 'radialBlur', 'surfaceBlur', 'lensBlur'])]],
      ['Galería de desenfoques', adjItems('adj:', ['fieldBlur', 'irisBlur', 'tiltShift'])],
      ['Distorsionar', adjItems('adj:', ['wave', 'displace', 'spherize', 'pinch', 'twirl', 'polar', 'shear', 'ripple', 'zigzag', 'glass'])],
      ['Enfocar', [['Enfocar', 'ins:sharpen'], ['Enfocar más', 'ins:sharpenMore'], ['Máscara de enfoque…', 'adj:unsharpMask']]],
      ['Estilizar', [['Hallar bordes', 'ins:findEdges'], ['Solarizar', 'ins:solarize'], ...adjItems('adj:', ['emboss', 'diffuse', 'wind', 'tiles', 'traceContour', 'glowingEdges', 'oilPaint'])]],
      ['Artísticos', adjItems('adj:', ['posterEdges', 'cutout', 'sketch', 'watercolor', 'neon', 'stainedGlass', 'texturizer', 'filmGrain'])],
      ['Interpretar', [...adjItems('adj:', ['clouds', 'diffClouds', 'fibers', 'lensFlare', 'lighting']), ['Fractales…', 'fractals']]],
      ['Pixelizar', [['Fragmentar', 'ins:fragment'], ['Facetado', 'ins:facet'], ...adjItems('adj:', ['mosaic', 'crystallize', 'pointillize', 'colorHalftone'])]],
      ['Ruido', [['Destramar', 'ins:despeckle'], ...adjItems('adj:', ['addNoise', 'median', 'dust', 'reduceNoise'])]],
      ['Otro', adjItems('adj:', ['custom', 'highPass', 'offset', 'minimum', 'maximum', 'vignette'])],
    ]],
    ['Vista', [
      ['Acercar', 'zoomIn', 'Ctrl++'], ['Alejar', 'zoomOut', 'Ctrl+-'], ['Encajar en pantalla', 'zoomFit', 'Ctrl+0'], ['100 %', 'zoom100', 'Ctrl+1'], ['Pantalla completa', 'fullscreen', 'F'], SEP,
      ['Cuadrícula', 'toggleGrid', "Ctrl+'"], ['Reglas', 'toggleRulers', 'Ctrl+R'], ['Mostrar/ocultar paneles', 'togglePanels', 'Tab'], SEP,
      ['Ajustar (imán)', 'toggleSnap'], ['Mostrar/ocultar guías', 'toggleGuides', 'Ctrl+;'], ['Nueva guía…', 'newGuide'], ['Nueva composición de guías…', 'guideLayout'], ['Borrar guías', 'clearGuides'],
    ]],
    ['Ventana', [['Color', 'panel:color'], ['Muestras', 'panel:swatches'], ['Pincel', 'panel:brush'], SEP, ['Propiedades', 'panel:props'], ['Ajustes', 'panel:adjust'], ['Histograma', 'panel:hist'], SEP, ['Capas', 'panel:layers'], ['Canales', 'panel:channels'], ['Trazados', 'panel:paths'], SEP, ['Historia', 'panel:history'], ['Acciones', 'panel:actions']]],
    ['Ayuda', [['Atajos de teclado', 'shortcuts', 'F1'], ['Acerca de CreatePhotographer', 'about']]],
  ];

  function initMenubar() {
    const nav = document.querySelector('.menu-nav');
    const build = items => `<div class="dropdown">${items.map(it => {
      if (it === SEP) return '<hr/>';
      const [label, act, key] = it;
      if (Array.isArray(act)) return `<div class="sub"><button class="has-sub">${label}<span class="arrow">›</span></button>${build(act)}</div>`;
      return `<button data-action="${act}">${label}${kbd(key)}</button>`;
    }).join('')}</div>`;
    nav.innerHTML = MENUS().map(([title, items]) => `<div class="menu-item">${title}${build(items)}</div>`).join('');
    const tops = nav.querySelectorAll(':scope > .menu-item');
    tops.forEach(item => {
      item.addEventListener('click', e => {
        if (e.target.closest('.dropdown')) return;
        const open = item.classList.contains('open');
        tops.forEach(i => i.classList.remove('open'));
        if (!open) item.classList.add('open');
        e.stopPropagation();
      });
      item.addEventListener('mouseenter', () => { if (nav.querySelector('.menu-item.open') && !item.classList.contains('open')) { tops.forEach(i => i.classList.remove('open')); item.classList.add('open'); } });
    });
    nav.addEventListener('click', e => {
      const b = e.target.closest('[data-action]'); if (!b) return;
      e.stopPropagation();
      tops.forEach(i => i.classList.remove('open'));
      handleAction(b.dataset.action);
    });
    document.addEventListener('click', () => tops.forEach(i => i.classList.remove('open')));
  }

  // ── Acciones ──────────────────────────────────────────────────────────────
  const commitAfter = (label, fn) => { fn(); Canvas.composite(); Layers.commit(label); };
  const topModal = () => [...document.querySelectorAll('.modal:not(.hidden)')].at(-1);

  // operaciones con parámetros (también las usan las acciones grabadas)
  const OPS = {
    resample: (w, h) => docOp('Tamaño de imagen', () => Layers.resample(w, h)), resize: (w, h, ax, ay) => docOp('Tamaño de lienzo', () => Layers.resize(w, h, ax, ay)),
    fit: n => { const { width: w, height: h } = Layers.getSize(), k = Math.min(1, n / Math.max(w, h)); if (k < 1) docOp('Tamaño de imagen', () => Layers.resample(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)))); },
    rotate: a => docOp('Rotar lienzo', () => Layers.rotateCanvas(a)), modSel: (k, n) => Selection[k](n), fill: (c, o, m) => Tools.fillWith(c, o, m), strokeSel: (w, c, p) => Tools.strokeSelection(w, c, p),
    colorRange: (c, f) => Selection.colorRange(c, f), style: s => commitAfter('Estilo de capa', () => { Object.assign(Layers.getActive().styles, JSON.parse(JSON.stringify(s))); }),
    layer: p => commitAfter('Opciones de capa', () => { Object.assign(Layers.getActive(), p); }), newadj: (k, p) => { Layers.addAdjustment(k, Adjust.defaults(k, p)); Canvas.composite(); Layers.commit('Capa de ajuste'); },
    gen: (g, n) => { Layers.addGen(JSON.parse(JSON.stringify(g)), n); Canvas.composite(); Layers.commit('Capa de relleno'); },
  };
  function runOp(name, ...args) { OPS[name](...args); Actions.rec('op', [name, ...args]); }

  // órdenes sin parámetros que se graban en las acciones
  const RECORD = new Set(['cut', 'copy', 'copyMerged', 'paste', 'pasteInPlace', 'pasteInto', 'delete', 'contentFill', 'tRot180', 'tRot90', 'tRot-90', 'tFlipH', 'tFlipV', 'transformAgain', 'rot180', 'rot90', 'rot-90', 'flipCanvasH', 'flipCanvasV', 'cropSel', 'trim', 'newLayer', 'dupLayer', 'delLayer', 'viaCopy', 'viaCut', 'group', 'ungroup', 'maskReveal', 'maskHide', 'maskSel', 'maskSelHide', 'maskApply', 'maskDelete', 'clip', 'toSmart', 'rasterize', 'mergeDown', 'mergeVisible', 'stampVisible', 'flatten', 'selAll', 'deselect', 'reselect', 'selInvert', 'subject', 'similar', 'selFromLayer', 'copyStyle', 'pasteStyle', 'clearStyle', 'selToPath', 'textToPath', 'textToShape']);

  function handleAction(a) {
    if (RECORD.has(a) || /^(arr|al):/.test(a)) Actions.rec('cmd', a);
    const [pre, x, y] = a.split(':');
    if (y !== undefined || a.includes(':')) switch (pre) {
      case 'adj': return Adjust.open(x);
      case 'ins': return Adjust.instant(x);
      case 'arr': return commitAfter('Organizar', () => Layers.arrange(x));
      case 'al': return Tools.align(x);
      case 'mod': return modifySelection(x);
      case 'tf': return Tools.startTransform(x, y);
      case 'panel': return UI.showPanel(x);
      case 'newadj': { const l = Layers.addAdjustment(x, Adjust.defaults(x)); Canvas.composite(); if (Adjust.CATALOG[x]) Adjust.open(x, { layer: l, fresh: true }); Layers.commit('Capa de ajuste'); Actions.rec('op', ['newadj', x, l.adj.params]); return; }
      case 'gen': return newFill(x);
    }
    const l = Layers.getActive();
    switch (a) {
      // Archivo
      case 'new': return newDocDialog();
      case 'open': return Docs.pick('open');
      case 'place': return Docs.pick('place');
      case 'stack': return Docs.pick('stack');
      case 'dupDoc': return Docs.duplicate();
      case 'closeDoc': return Docs.close();
      case 'saveProject': return Docs.saveProject();
      case 'savePSD': return Docs.savePSD();
      case 'exportAs': return Docs.exportDialog();
      case 'exportPNG': return Docs.exportAs('png');
      case 'exportLayers': return Docs.exportLayers();
      case 'exportLayer': return Docs.exportLayer();
      case 'exportSVG': return Docs.exportSVG();
      case 'batch': return Actions.batchDialog();
      case 'contactSheet': return Docs.contactSheet();
      case 'print': return Docs.print();
      // Edición
      case 'undo': { if (Tools.isTransforming()) return Tools.cancelTransform(); const s = History.undo(); if (s) Layers.restoreSnapshot(s); return; }
      case 'redo': { const s = History.redo(); if (s) Layers.restoreSnapshot(s); return; }
      case 'fade': return Adjust.fade();
      case 'cut': return Tools.cut();
      case 'copy': return Tools.copy(false);
      case 'copyMerged': return Tools.copy(true);
      case 'paste': return Tools.paste(false);
      case 'pasteInPlace': return Tools.paste(true);
      case 'pasteInto': return Selection.has() ? Tools.paste('into') : toast('Haz una selección para pegar dentro');
      case 'delete': return Tools.deleteArea();
      case 'findText': return findTextDialog();
      case 'fillDialog': return fillDialog();
      case 'strokeDialog': return strokeDialog();
      case 'contentFill': return Heal.contentAwareFill();
      case 'contentScale': return contentScaleDialog();
      case 'freeTransform': return Tools.startTransform();
      case 'transformAgain': return Tools.transformAgain();
      case 'tRot180': return Tools.transformQuick(180);
      case 'tRot90': return Tools.transformQuick(90);
      case 'tRot-90': return Tools.transformQuick(-90);
      case 'tFlipH': return Tools.transformQuick('flipH');
      case 'tFlipV': return Tools.transformQuick('flipV');
      case 'defineBrush': return dialog({ title: 'Definir pincel', note: 'Usa la selección (o toda la imagen): lo oscuro pinta, lo claro queda transparente.', fields: [{ id: 'n', label: 'Nombre', type: 'text', value: 'Mi pincel' }], ok: v => { Tools.opts.tip = Brush.defineTip(v.n || 'Pincel'); UI.renderBrushPanel(); UI.showPanel('brush'); toast('Pincel definido'); } });
      case 'definePattern': return Patterns.define();
      // Imagen
      case 'imageSize': return imageSizeDialog();
      case 'canvasSize': return canvasSizeDialog();
      case 'rot180': return docOp('Rotar 180°', () => Layers.rotateCanvas(180));
      case 'rot90': return docOp('Rotar 90°', () => Layers.rotateCanvas(90));
      case 'rot-90': return docOp('Rotar -90°', () => Layers.rotateCanvas(-90));
      case 'rotArb': return dialog({ title: 'Rotar lienzo', fields: [{ id: 'a', label: 'Ángulo (°)', type: 'number', value: 15, min: -359, max: 359 }], ok: v => runOp('rotate', +v.a) });
      case 'straighten': return Tools.straighten();
      case 'flipCanvasH': return docOp('Voltear lienzo H', () => Layers.flipCanvas('h'));
      case 'flipCanvasV': return docOp('Voltear lienzo V', () => Layers.flipCanvas('v'));
      case 'cropSel': return Selection.has() ? Tools.cropToSelection() : toast('Haz una selección para recortar');
      case 'trim': return Tools.trim();
      case 'applyImage': return applyImageDialog();
      case 'calculations': return calculationsDialog();
      // Capa
      case 'newLayer': return commitAfter('Nueva capa', () => Layers.addLayer());
      case 'dupLayer': return commitAfter('Duplicar capa', () => Layers.duplicateLayer());
      case 'delLayer': return commitAfter('Eliminar capa', () => Layers.deleteLayer());
      case 'viaCopy': return commitAfter('Capa vía copiar', () => Layers.layerVia(false));
      case 'viaCut': return commitAfter('Capa vía cortar', () => Layers.layerVia(true));
      case 'group': return commitAfter('Agrupar capas', () => Layers.groupSelected());
      case 'ungroup': return commitAfter('Desagrupar capas', () => Layers.ungroup());
      case 'linkLayers': return commitAfter('Enlazar capas', () => Layers.linkSelected());
      case 'arrReverse': return commitAfter('Invertir orden', () => Layers.reverseSelected());
      case 'layerStyle': return UI.layerStyleDialog();
      case 'copyStyle': return Layers.copyStyle();
      case 'pasteStyle': return commitAfter('Pegar estilo de capa', () => Layers.pasteStyle());
      case 'clearStyle': return commitAfter('Borrar estilo de capa', () => Layers.clearStyle());
      case 'editLayer': return editLayer(l);
      case 'maskReveal': return commitAfter('Máscara de capa', () => Layers.addMask('reveal'));
      case 'maskHide': return commitAfter('Máscara de capa', () => Layers.addMask('hide'));
      case 'maskSel': return commitAfter('Máscara de capa', () => Layers.addMask('selection'));
      case 'maskSelHide': if (!Selection.has()) return toast('No hay selección'); Selection.invert(); return commitAfter('Máscara de capa', () => Layers.addMask('selection'));
      case 'maskToggle': return commitAfter('Activar/desactivar máscara', () => Layers.toggleMaskEnabled());
      case 'maskLink': if (!l.mask) return toast('La capa no tiene máscara'); l.maskLinked = !l.maskLinked; return Layers.commit(l.maskLinked ? 'Enlazar máscara' : 'Desenlazar máscara');
      case 'maskToSel': if (!l.mask) return toast('La capa no tiene máscara'); return Selection.combine(s => s.drawImage(Layers.getMaskAlpha(l), 0, 0), 'new', 0);
      case 'maskApply': return commitAfter('Aplicar máscara', () => Layers.deleteMask(true));
      case 'maskDelete': return commitAfter('Eliminar máscara', () => Layers.deleteMask(false));
      case 'clip': return commitAfter('Máscara de recorte', () => Layers.toggleClip());
      case 'lockAll': l.locked = !l.locked; return Layers.commit(l.locked ? 'Bloquear capa' : 'Desbloquear capa');
      case 'lockAlpha': l.lockAlpha = !l.lockAlpha; return Layers.commit('Bloquear transparencia');
      case 'toSmart': return commitAfter('Convertir en objeto inteligente', () => Layers.toSmart());
      case 'smartReplace': return l.smart ? Docs.pick('replace') : toast('La capa activa no es un objeto inteligente');
      case 'smartExport': return l.smart ? l.smart.src.toBlob(b => Canvas.download(b, l.name + '.png')) : toast('La capa activa no es un objeto inteligente');
      case 'smartReset': { if (!l.smart) return toast('La capa activa no es un objeto inteligente'); const s = l.smart, b = Paths.bounds([{ closed: true, pts: s.pts.map(p => ({ x: p.x, y: p.y, ix: p.x, iy: p.y, ox: p.x, oy: p.y })) }]), w = s.src.width, h = s.src.height, X = Math.round(b.x + b.w / 2 - w / 2), Y = Math.round(b.y + b.h / 2 - h / 2); l.smart = { src: s.src, nx: 1, ny: 1, pts: [{ x: X, y: Y }, { x: X + w, y: Y }, { x: X, y: Y + h }, { x: X + w, y: Y + h }] }; Layers.render(l); return commitAfter('Restaurar objeto inteligente', () => {}); }
      case 'rasterize': return commitAfter('Rasterizar', () => Layers.rasterize());
      case 'mergeDown': return commitAfter('Combinar capas', () => Layers.mergeDown());
      case 'mergeVisible': return commitAfter('Combinar visibles', () => Layers.mergeVisible());
      case 'stampVisible': return commitAfter('Sellar visibles', () => Layers.stampVisible());
      case 'flatten': return commitAfter('Acoplar imagen', () => Layers.flatten());
      // Texto
      case 'warpText': return warpTextDialog();
      case 'textOrient': return l.text ? Tools.updateTextStyle({ vertical: !l.text.vertical }) : toast('Selecciona una capa de texto');
      case 'textOnPath': { if (!l.text) return toast('Selecciona una capa de texto'); if (l.text.path) return Tools.updateTextStyle({ path: null }); const p = Paths.current(); if (p) Tools.updateTextStyle({ path: JSON.parse(JSON.stringify(p)), pathStart: 0 }); return; }
      case 'textToPath': case 'textToShape': { if (!l.text) return toast('Selecciona una capa de texto'); const s = Selection.snapshot(); Selection.fromLayer(l); Paths.fromSelection(); Selection.restore(s); if (a === 'textToShape') { const p = JSON.parse(JSON.stringify(Paths.current())), n = l.name; Paths.remove(); l.visible = false; Layers.addVector({ paths: p, fill: l.text.color, stroke: null, width: 4 }, n); Canvas.composite(); Layers.commit('Convertir texto en forma'); } return; }
      case 'lorem': return l.text ? (Layers.updateText(l, { content: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.' }), Layers.commit('Lorem Ipsum')) : toast('Selecciona una capa de texto');
      // Selección
      case 'selAll': return Selection.all();
      case 'deselect': return Selection.clear();
      case 'reselect': return Selection.reselect();
      case 'selInvert': return Selection.invert();
      case 'subject': return SmartSel.subject();
      case 'refine': return SmartSel.refine();
      case 'similar': return selectSimilar();
      case 'tfSel': return Selection.has() ? Tools.startTransform('affine', undefined, true) : toast('No hay selección');
      case 'quickMask': Channels.toggleQuick(); $('quick-mask').classList.toggle('on', Channels.isQuick()); return;
      case 'saveSel': return Selection.has() ? dialog({ title: 'Guardar selección', fields: [{ id: 'n', label: 'Nombre', type: 'text', value: 'Alfa ' + (Channels.getList().length + 1) }], ok: v => Channels.saveSelection(v.n) }) : toast('No hay selección');
      case 'loadSel': return dialog({ title: 'Cargar selección', fields: [{ id: 'c', label: 'Canal', type: 'select', options: [...Channels.getList().map(c => [c.id, c.name]), ['rgb', 'Luminosidad (RGB)'], ['r', 'Rojo'], ['g', 'Verde'], ['b', 'Azul']] }, { id: 'm', label: 'Operación', type: 'select', options: [['new', 'Nueva selección'], ['add', 'Añadir'], ['subtract', 'Restar'], ['intersect', 'Intersecar']] }, { id: 'i', label: 'Invertir', type: 'check' }], ok: v => { Channels.loadSelection(v.c, v.m); if (v.i) Selection.invert(); } });
      case 'selToPath': return Paths.fromSelection();
      case 'colorRange': return dialog({ title: 'Gama de colores', side: true, note: 'Selecciona los píxeles parecidos al color elegido.', fields: [{ id: 'c', label: 'Color', type: 'color', value: toHex(ColorWheel.getFgColor()) }, { id: 'f', label: 'Tolerancia', type: 'range', min: 0, max: 200, value: 40 }], onInput: v => Selection.colorRange(v.c, +v.f), onCancel: () => Selection.clear(), ok: v => runOp('colorRange', v.c, +v.f) });
      case 'selFromLayer': return Selection.fromLayer(l);
      // Filtro
      case 'repeatFilter': return Adjust.repeat();
      case 'gallery': return galleryDialog();
      case 'liquify': return Warp.liquify();
      case 'fractals': if (!Layers.paintable()) return; Fractals.onModeChange(); return openModal('modal-fractals');
      // Vista
      case 'zoomIn': return Canvas.zoom(1);
      case 'zoomOut': return Canvas.zoom(-1);
      case 'zoomFit': return Canvas.zoomFit();
      case 'zoom100': return Canvas.zoomTo(1);
      case 'fullscreen': return document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => toast('El navegador no permitió la pantalla completa'));
      case 'toggleGrid': return Canvas.toggleGrid();
      case 'toggleRulers': return Canvas.toggleRulers();
      case 'toggleSnap': return Guides.toggleSnap();
      case 'toggleGuides': case 'toggleExtras': return Guides.toggle();
      case 'newGuide': return Guides.dialogNew();
      case 'guideLayout': return Guides.dialogLayout();
      case 'clearGuides': return Guides.clear();
      case 'togglePanels': return document.body.classList.toggle('panels-hidden');
      case 'shortcuts': return shortcutsDialog();
      case 'about': return dialog({ title: 'CreatePhotographer 3.0', note: 'Editor de imágenes por capas que corre 100 % en el navegador, sin dependencias ni servidor. Abre y guarda PSD; grupos, capas de ajuste, objetos y filtros inteligentes, máscaras y estilos; selecciones, trazados y canales; corrección según contenido; acciones y lotes.', fields: [], okLabel: 'Cerrar', noCancel: true });
    }
  }
  function docOp(label, fn) { if (Tools.isTransforming()) Tools.commitTransform(); if (Channels.isQuick()) Channels.toggleQuick(); fn(); Canvas.init(); Layers.commit(label); }
  function modifySelection(kind) {
    if (!Selection.has()) return toast('No hay selección');
    const t = { border: 'Borde', smooth: 'Suavizar', expand: 'Expandir', contract: 'Contraer', feather: 'Calar' }[kind];
    dialog({ title: `${t} selección`, fields: [{ id: 'n', label: kind === 'feather' ? 'Radio de calado (px)' : kind === 'smooth' ? 'Radio de muestra (px)' : kind === 'border' ? 'Anchura (px)' : `${t} en (px)`, type: 'number', value: kind === 'feather' ? 10 : 4, min: 1, max: 500 }], ok: v => runOp('modSel', kind, +v.n) });
  }
  // color medio de la selección → píxeles parecidos en toda la imagen
  function selectSimilar() {
    if (!Selection.has()) return toast('No hay selección'); const s = Layers.pixelSource(), { width: w, height: h } = s, d = s.getContext('2d').getImageData(0, 0, w, h).data, m = Selection.getMask().getContext('2d').getImageData(0, 0, w, h).data; let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (m[i + 3] > 127 && d[i + 3]) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } if (n) Selection.colorRange('#' + Utils.rgbToHex(r / n, g / n, b / n), Math.max(8, Tools.opts.tolerance), 'add');
  }
  function fillHistory(op, mode) {
    const l = Layers.getActive(), src = History.getSteps()[Tools.historySource()]?.data.layers.find(q => q.id === l.id); if (!Layers.paintable()) return; const t = Layers.getEditCanvas();
    if (!src || src.canvas.width !== t.width || src.canvas.height !== t.height || t !== l.canvas) return toast('El estado de origen no tiene esta capa con el mismo tamaño');
    Selection.apply(t, c => { c.save(); if (mode === 'source-over' && op === 100) c.globalCompositeOperation = 'copy'; c.globalAlpha = op / 100; if (mode !== 'source-over') c.globalCompositeOperation = Blend.NATIVE.has(mode) ? mode : 'source-over'; c.drawImage(src.canvas, 0, 0); c.restore(); }); Canvas.composite(); Layers.commit('Rellenar con historia');
  }

  // ── Capas de relleno, forma y ajuste ──────────────────────────────────────
  function newFill(type) {
    const g = type === 'solid' ? { type, color: toHex(ColorWheel.getFgColor()) } : type === 'gradient' ? { type: 'gradient', kind: 'linear', stops: JSON.parse(JSON.stringify(Tools.opts.gradStops)), angle: 90, scale: 100, reverse: false } : { type, id: Tools.opts.pattern, scale: 100 };
    const l = Layers.addGen(g, { solid: 'Color sólido', gradient: 'Degradado', pattern: 'Motivo' }[type]); Canvas.composite(); editLayer(l, () => { Layers.deleteLayer(Layers.getAll().indexOf(l)); Canvas.composite(); });
  }
  function editLayer(l, undoNew) {
    if (l.adj) return Adjust.CATALOG[l.adj.key] ? Adjust.open(l.adj.key, { layer: l }) : toast('Este ajuste no tiene opciones');
    if (l.text) { activateTool(l.text.vertical ? 'vtext' : 'text'); return toast('Clic sobre el texto para editarlo'); }
    if (l.smart) return l.filters?.length ? Adjust.open(l.filters.at(-1).key, { layer: l, filter: l.filters.length - 1 }) : toast('Aplica un filtro o usa Capa › Objetos inteligentes › Reemplazar contenido');
    if (l.vector) return UI.showPanel('props'); if (!l.gen) return UI.layerStyleDialog();
    const g = l.gen, before = JSON.parse(JSON.stringify(g)), draw = () => { Layers.render(l); Canvas.composite(); };
    const done = () => { Layers.commit(undoNew ? 'Capa de relleno' : 'Editar relleno'); if (undoNew) Actions.rec('op', ['gen', JSON.parse(JSON.stringify(l.gen)), l.name]); }, back = undoNew || (() => { l.gen = before; draw(); });
    if (g.type === 'solid') return dialog({ title: 'Color sólido', side: true, fields: [{ id: 'c', label: 'Color', type: 'color', value: g.color }], onInput: v => { g.color = v.c; draw(); }, ok: done, onCancel: back });
    if (g.type === 'pattern') return dialog({ title: 'Relleno de motivo', side: true, fields: [{ id: 'p', label: 'Motivo', type: 'select', options: Patterns.options(), value: g.id }, { id: 's', label: 'Escala (%)', type: 'range', min: 5, max: 500, value: g.scale || 100 }], onInput: v => { g.id = v.p; g.scale = +v.s; draw(); }, ok: done, onCancel: back });
    const w = dialog({ title: 'Relleno de degradado', side: true, html: '<div class="adj-row"><span>Degradado</span><button type="button" class="gr-btn checker"><i></i></button></div>', fields: [{ id: 't', label: 'Estilo', type: 'select', options: GRAD, value: gradKind(g) }, { id: 'a', label: 'Ángulo (°)', type: 'range', min: -180, max: 180, value: g.angle ?? 90 }, { id: 's', label: 'Escala (%)', type: 'range', min: 10, max: 300, value: g.scale || 100 }, { id: 'r', label: 'Invertir', type: 'check', value: g.reverse }],
      onInput: v => { g.kind = v.t; g.angle = +v.a; g.scale = +v.s; g.reverse = v.r; draw(); }, ok: done, onCancel: back });
    const i = w.querySelector('.gr-btn i'), paint = () => { i.style.background = Gradients.css(g.stops); }; paint(); w.querySelector('.gr-btn').addEventListener('click', () => Gradients.edit(g.stops, st => { g.stops = st; paint(); draw(); }));
  }
  const GRAD = [['linear', 'Lineal'], ['radial', 'Radial'], ['angle', 'Angular'], ['reflected', 'Reflejado'], ['diamond', 'Diamante']], gradKind = g => g.kind || 'linear';

  // ── Aplicar imagen y cálculos ─────────────────────────────────────────────
  const SRC = () => [['merged', 'Combinada'], ...Layers.getAll().filter(l => l.kind !== 'group' && !l.adj).map(l => [String(l.id), l.name]).reverse(), ...Channels.getList().map(c => ['ch:' + c.id, 'Canal ' + c.name])], CHAN = [['rgb', 'RGB'], ['l', 'Gris (luminosidad)'], ['r', 'Rojo'], ['g', 'Verde'], ['b', 'Azul'], ['a', 'Transparencia']];
  function sourceCanvas(id, ch, inv) {
    const { width: w, height: h } = Layers.getSize(), c = Layers.newCanvas(w, h), x = c.getContext('2d'), l = Layers.byId(+id); x.drawImage(id === 'merged' ? Canvas.flattenedCanvas() : id.startsWith('ch:') ? Channels.getList().find(q => 'ch:' + q.id === id).canvas : l.display || l.canvas, 0, 0);
    const im = x.getImageData(0, 0, w, h), d = im.data; for (let i = 0; i < d.length; i += 4) { if (ch !== 'rgb') { const v = ch === 'l' ? 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] : ch === 'a' ? d[i + 3] : d[i + { r: 0, g: 1, b: 2 }[ch]]; d[i] = d[i + 1] = d[i + 2] = v; if (ch === 'a') d[i + 3] = 255; } if (inv) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } } x.putImageData(im, 0, 0); return c;
  }
  const BL = () => UI.BLENDS.filter(b => b[0] !== 'pass-through');
  function applyImageDialog() {
    if (!Layers.paintable()) return; const t = Layers.getEditCanvas(), base = Layers.newCanvas(t.width, t.height); base.getContext('2d').drawImage(t, 0, 0); const put = c => { const x = t.getContext('2d'); x.save(); x.globalCompositeOperation = 'copy'; x.drawImage(c, 0, 0); x.restore(); };
    const cache = {}, draw = v => { const k = v.s + v.c + v.i, src = cache[k] || (cache[k] = sourceCanvas(v.s, v.c, v.i)); put(base); Blend.draw(t.getContext('2d'), src, v.m, v.o / 100); Selection.clipResult(t, base); Layers.markEdited(); Canvas.composite(); };
    const src0 = SRC(); src0.forEach(([id]) => { if (id === 'merged') cache.mergedrgbfalse = sourceCanvas(id, 'rgb', false); });
    dialog({ title: 'Aplicar imagen', side: true, fields: [{ id: 's', label: 'Origen', type: 'select', options: src0, value: 'merged' }, { id: 'c', label: 'Canal', type: 'select', options: CHAN, value: 'rgb' }, { id: 'i', label: 'Invertir', type: 'check', value: false }, { id: 'm', label: 'Fusión', type: 'select', options: BL(), value: 'multiply' }, { id: 'o', label: 'Opacidad', type: 'range', min: 0, max: 100, value: 100 }], onInput: draw, ok: v => { draw(v); Layers.commit('Aplicar imagen'); }, onCancel: () => { put(base); Layers.markEdited(); Canvas.composite(); } });
    draw({ s: 'merged', c: 'rgb', i: false, m: 'multiply', o: 100 });
  }
  function calculationsDialog() {
    const two = n => [{ id: 's' + n, label: `Origen ${n}`, type: 'select', options: SRC(), value: 'merged' }, { id: 'c' + n, label: 'Canal', type: 'select', options: CHAN.slice(1), value: n === 1 ? 'r' : 'l' }, { id: 'i' + n, label: 'Invertir', type: 'check', value: false }];
    dialog({ title: 'Cálculos', fields: [...two(1), ...two(2), { id: 'm', label: 'Fusión', type: 'select', options: BL(), value: 'multiply' }, { id: 'o', label: 'Opacidad', type: 'range', min: 0, max: 100, value: 100 }, { id: 'out', label: 'Resultado', type: 'select', options: [['ch', 'Nuevo canal'], ['sel', 'Selección']], value: 'ch' }],
      ok: v => { const r = sourceCanvas(v.s2, v.c2, v.i2), x = r.getContext('2d'); Blend.draw(x, sourceCanvas(v.s1, v.c1, v.i1), v.m, v.o / 100); const im = x.getImageData(0, 0, r.width, r.height), d = im.data; for (let i = 0; i < d.length; i += 4) { d[i + 3] = d[i] * d[i + 3] / 255; } x.putImageData(im, 0, 0); const old = Selection.snapshot(); Selection.combine(s => s.drawImage(r, 0, 0), 'new', 0); if (v.out === 'ch') { Channels.saveSelection('Cálculos'); Selection.restore(old); UI.showPanel('channels'); } } });
  }
  function contentScaleDialog() {
    if (!Layers.paintable()) return; const t = Layers.getEditCanvas(), b = Selection.has() ? { x: 0, y: 0, w: t.width, h: t.height } : Warp.alphaBounds(t); if (!b) return toast('La capa está vacía');
    dialog({ title: 'Escala según contenido', note: 'Quita o añade costuras de píxeles poco importantes en vez de aplastar la imagen. ' + (Selection.has() ? 'La selección actual queda protegida.' : 'Si seleccionas antes una zona, quedará protegida.'), fields: [{ id: 'w', label: 'Anchura (%)', type: 'range', min: 25, max: 200, value: 75 }, { id: 'h', label: 'Altura (%)', type: 'range', min: 25, max: 200, value: 100 }, { id: 'c', label: 'Ajustar también el lienzo', type: 'check', value: false }],
      ok: v => Heal.busy('Calculando costuras…', () => { const part = c => { const o = Layers.newCanvas(b.w, b.h); o.getContext('2d').drawImage(c, -b.x, -b.y); return o; }, nw = Math.max(2, Math.round(b.w * v.w / 100)), nh = Math.max(2, Math.round(b.h * v.h / 100)), o = Warp.contentScale(part(t), nw, nh, Selection.has() ? part(Selection.getMask()) : null), l = Layers.getActive(); Selection.clear(); if (v.c) { Layers.resize(nw, nh, 0, 0); } const T = v.c ? l.canvas : t, x = T.getContext('2d'); x.clearRect(0, 0, T.width, T.height); x.drawImage(o, v.c ? 0 : Math.round(b.x + (b.w - nw) / 2), v.c ? 0 : Math.round(b.y + (b.h - nh) / 2)); if (v.c) Canvas.init(); Layers.markEdited(); Canvas.composite(); Layers.commit('Escala según contenido'); }) });
  }

  // ── Texto ─────────────────────────────────────────────────────────────────
  function warpTextDialog() {
    const l = Layers.getActive(); if (!l.text) return toast('Selecciona una capa de texto'); const old = l.text.warp || null, w0 = old || { style: 'arc', bend: 50 }, set = v => Layers.updateText(l, { warp: v.s === 'none' ? null : { style: v.s, bend: +v.b } });
    dialog({ title: 'Deformar texto', side: true, fields: [{ id: 's', label: 'Estilo', type: 'select', options: Warp.TEXT_STYLES, value: w0.style }, { id: 'b', label: 'Curvatura (%)', type: 'range', min: -100, max: 100, value: w0.bend }], onInput: set, ok: v => { set(v); Layers.commit('Deformar texto'); }, onCancel: () => Layers.updateText(l, { warp: old }) }); set({ s: w0.style, b: w0.bend });
  }
  function findTextDialog() {
    dialog({ title: 'Buscar y reemplazar texto', fields: [{ id: 'a', label: 'Buscar', type: 'text', value: '' }, { id: 'b', label: 'Reemplazar por', type: 'text', value: '' }, { id: 'c', label: 'Distinguir mayúsculas', type: 'check' }], okLabel: 'Reemplazar todo', ok: v => { if (!v.a) return; const re = new RegExp(v.a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), v.c ? 'g' : 'gi'); let n = 0; Layers.getAll().filter(l => l.text).forEach(l => { const k = (l.text.content.match(re) || []).length; if (k) { n += k; Layers.updateText(l, { content: l.text.content.replace(re, () => v.b) }); } }); if (n) Layers.commit('Reemplazar texto'); toast(n ? `${n} reemplazo${n > 1 ? 's' : ''}` : 'No se encontró ese texto'); } });
  }

  // ── Galería de filtros ────────────────────────────────────────────────────
  function galleryDialog() {
    if (!Layers.getActive().smart && !Layers.paintable()) return; const keys = ['oilPaint', 'watercolor', 'sketch', 'posterEdges', 'cutout', 'neon', 'stainedGlass', 'texturizer', 'filmGrain', 'glowingEdges', 'crystallize', 'pointillize', 'colorHalftone', 'mosaic', 'glass', 'emboss', 'tiles', 'traceContour', 'wind', 'lighting'];
    const s = Layers.pixelSource(), k = 150 / Math.max(s.width, s.height), t = Layers.newCanvas(Math.max(1, Math.round(s.width * k)), Math.max(1, Math.round(s.height * k))); t.getContext('2d').drawImage(s, 0, 0, t.width, t.height);
    const w = dialog({ title: 'Galería de filtros', wide: true, html: `<div class="gallery">${keys.map(q => `<button data-k="${q}"><span class="checker"></span>${Adjust.defOf(q).title}</button>`).join('')}</div>`, fields: [], okLabel: 'Cerrar', noCancel: true }); let i = 0;
    const next = () => { if (!w.isConnected || i >= keys.length) return; const q = keys[i++]; try { const o = Layers.newCanvas(t.width, t.height); o.getContext('2d').drawImage(t, 0, 0); const r = Adjust.process(q, o, Adjust.defaults(q), true); w.querySelector(`[data-k="${q}"] span`).append(r); } catch (e) { console.warn(q, e); } setTimeout(next, 10); }; next();
    w.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { w.querySelector('[data-o]').click(); Adjust.open(b.dataset.k); } });
  }

  // ── Diálogos genéricos ────────────────────────────────────────────────────
  function dialog({ title, note, fields, ok, okLabel = 'OK', noCancel, onInput, onCancel, html = '', side, wide }) {
    const wrap = document.createElement('div');
    wrap.className = 'modal' + (side ? ' adj-modal' : '') + (topModal() ? ' dlg-top' : '');
    wrap.innerHTML = `<div class="modal-box dlg${side ? ' adj-box' : ''}${wide ? ' wide' : ''}"><h2>${title}</h2>${note ? `<p class="dlg-note">${note}</p>` : ''}${html}
      <div class="dlg-fields">${fields.map(f => {
        if (f.type === 'select') return `<label class="adj-row"><span>${f.label}</span><select data-f="${f.id}">${f.options.map(([k, t]) => `<option value="${k}" ${k === f.value ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
        if (f.type === 'check') return `<label class="adj-row adj-check"><input type="checkbox" data-f="${f.id}" ${f.value ? 'checked' : ''}><span>${f.label}</span></label>`;
        if (f.type === 'color') return `<label class="adj-row"><span>${f.label}</span><input type="color" data-f="${f.id}" value="${f.value}"></label>`;
        if (f.type === 'range') return `<label class="adj-row"><span>${f.label}</span><input type="range" data-f="${f.id}" min="${f.min}" max="${f.max}" step="${f.step || 1}" value="${f.value}"><output>${f.value}</output></label>`;
        return `<label class="adj-row"><span>${f.label}</span><input type="${f.type || 'number'}" data-f="${f.id}" value="${esc(f.value)}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} step="${f.step || 'any'}"></label>`;
      }).join('')}</div>
      <div class="modal-actions">${noCancel ? '' : '<button class="btn-secondary" data-c>Cancelar</button>'}<button class="btn-primary" data-o>${okLabel}</button></div></div>`;
    document.body.appendChild(wrap);
    const values = () => Object.fromEntries([...wrap.querySelectorAll('[data-f]')].map(el => [el.dataset.f, el.type === 'checkbox' ? el.checked : el.value]));
    wrap.querySelectorAll('input[data-f][type=range]').forEach(r => r.addEventListener('input', () => { if (r.nextElementSibling) r.nextElementSibling.textContent = r.value; }));
    if (onInput) wrap.addEventListener('input', () => onInput(values(), wrap));
    const close = go => { document.removeEventListener('keydown', key, true); const v = values(); wrap.remove(); if (go) ok && ok(v, wrap); else onCancel && onCancel(); };
    const key = e => { if (topModal() !== wrap) return; if (e.key === 'Escape') { e.stopPropagation(); close(false); } else if (e.key === 'Enter' && !/BUTTON|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); e.stopPropagation(); close(true); } };
    document.addEventListener('keydown', key, true);
    wrap.querySelector('[data-o]').addEventListener('click', () => close(true));
    wrap.querySelector('[data-c]')?.addEventListener('click', () => close(false));
    setTimeout(() => wrap.querySelector('input,select')?.focus(), 30);
    return wrap;
  }

    function newDocDialog() {
    const presets = [['800x600', 'Predeterminado · 800 × 600'], ['1920x1080', 'HD · 1920 × 1080'], ['1080x1080', 'Cuadrado · 1080 × 1080'], ['1080x1920', 'Historia vertical · 1080 × 1920'], ['2480x3508', 'A4 a 300 ppp · 2480 × 3508'], ['1280x720', 'Miniatura · 1280 × 720']];
    const w = dialog({
      title: 'Nuevo documento',
      fields: [{ id: 'name', label: 'Nombre', type: 'text', value: 'Sin título' }, { id: 'preset', label: 'Ajuste preestablecido', type: 'select', options: presets, value: '800x600' },
        { id: 'w', label: 'Anchura (px)', type: 'number', value: 800, min: 1, max: 8000 }, { id: 'h', label: 'Altura (px)', type: 'number', value: 600, min: 1, max: 8000 },
        { id: 'bg', label: 'Contenido de fondo', type: 'select', options: [['white', 'Blanco'], ['black', 'Negro'], ['bgcolor', 'Color de fondo'], ['transparent', 'Transparente']], value: 'white' }],
      ok: v => {
        const W = Utils.clamp(+v.w, 1, 8000), H = Utils.clamp(+v.h, 1, 8000);
        Docs.create(v.name || 'Sin título', () => { Layers.init(W, H, v.bg === 'bgcolor' ? ColorWheel.getBgColor() : v.bg); }, 'Nuevo');
      },
    });
    w.querySelector('[data-f="preset"]').addEventListener('change', e => { const [a, b] = e.target.value.split('x'); w.querySelector('[data-f="w"]').value = a; w.querySelector('[data-f="h"]').value = b; });
  }
  function imageSizeDialog() {
    const { width, height } = Layers.getSize(), ratio = width / height;
    const w = dialog({ title: 'Tamaño de imagen', fields: [{ id: 'w', label: 'Anchura (px)', value: width, min: 1, max: 8000 }, { id: 'h', label: 'Altura (px)', value: height, min: 1, max: 8000 }, { id: 'keep', label: 'Restringir proporciones', type: 'check', value: true }],
      ok: v => runOp('resample', ...[Utils.clamp(Math.round(+v.w), 1, 8000), Utils.clamp(Math.round(+v.h), 1, 8000)]) });
    const W = w.querySelector('[data-f="w"]'), H = w.querySelector('[data-f="h"]'), K = w.querySelector('[data-f="keep"]');
    W.addEventListener('input', () => { if (K.checked) H.value = Math.round(W.value / ratio); });
    H.addEventListener('input', () => { if (K.checked) W.value = Math.round(H.value * ratio); });
  }
  function canvasSizeDialog() {
    const { width, height } = Layers.getSize();
    let ax = 0.5, ay = 0.5;
    const anchor = `<div class="anchor">${[0, .5, 1].map(y => [0, .5, 1].map(x => `<button data-ax="${x}" data-ay="${y}" class="${x === .5 && y === .5 ? 'on' : ''}"></button>`).join('')).join('')}</div>`;
    const w = dialog({ title: 'Tamaño de lienzo', html: '<p class="dlg-note">Ancla</p>' + anchor, fields: [{ id: 'w', label: 'Anchura (px)', value: width, min: 1, max: 8000 }, { id: 'h', label: 'Altura (px)', value: height, min: 1, max: 8000 }],
      ok: v => runOp('resize', Utils.clamp(Math.round(+v.w), 1, 8000), Utils.clamp(Math.round(+v.h), 1, 8000), ax, ay) });
    w.querySelectorAll('.anchor button').forEach(b => b.addEventListener('click', () => { ax = +b.dataset.ax; ay = +b.dataset.ay; w.querySelectorAll('.anchor button').forEach(x => x.classList.toggle('on', x === b)); }));
  }
  function fillDialog() {
    dialog({ title: 'Rellenar', fields: [
      { id: 'c', label: 'Contenido', type: 'select', options: [['fg', 'Color frontal'], ['bg', 'Color de fondo'], ['custom', 'Color…'], ['black', 'Negro'], ['white', 'Blanco'], ['gray', '50 % gris'], ['pattern', 'Motivo'], ['content', 'Según el contenido'], ['history', 'Historia']], value: 'fg' },
      { id: 'col', label: 'Color personalizado', type: 'color', value: '#5aa9ff' },
      { id: 'pat', label: 'Motivo', type: 'select', options: Patterns.options(), value: Tools.opts.pattern },
      { id: 'mode', label: 'Modo', type: 'select', options: BL(), value: 'source-over' }, { id: 'op', label: 'Opacidad', type: 'range', min: 1, max: 100, value: 100 }],
      ok: v => { if (v.c === 'content') return Heal.contentAwareFill(); if (v.c === 'history') return fillHistory(+v.op, v.mode); Tools.opts.pattern = v.pat; runOp('fill', v.c === 'custom' ? v.col : v.c, +v.op, v.mode); } });
  }
  function strokeDialog() {
    dialog({ title: 'Contornear', fields: [{ id: 'w', label: 'Anchura (px)', value: 4, min: 1, max: 250 }, { id: 'c', label: 'Color', type: 'color', value: toHex(ColorWheel.getFgColor()) }, { id: 'loc', label: 'Posición', type: 'select', options: [['inside', 'Interior'], ['center', 'Centro'], ['outside', 'Exterior']], value: 'center' }],
      ok: v => runOp('strokeSel', +v.w, v.c, v.loc) });
  }
  function shortcutsDialog() {
    const rows = [['Herramientas', 'V M L W C I J B S Y E G R O P T A U H Z · Mayús+letra alterna el grupo'], ['Tamaño / dureza del pincel', '[  ]  ·  Mayús+[  ]'], ['Opacidad de la herramienta', '1 … 0'], ['Colores por defecto / intercambiar', 'D  ·  X'], ['Máscara rápida · Pantalla completa', 'Q  ·  F'],
      ['Mano temporal', 'Espacio'], ['Sumar / restar / intersecar selección', 'Mayús · Alt · Mayús+Alt'], ['Mover 1 / 10 px', 'Flechas · Mayús+Flechas'], ['Transformación libre · Repetir', 'Ctrl+T · Ctrl+Mayús+T'], ['Distorsionar una esquina al transformar', 'Ctrl+arrastrar'],
      ['Capa vía copiar / cortar', 'Ctrl+J · Ctrl+Mayús+J'], ['Agrupar / desagrupar', 'Ctrl+G · Ctrl+Mayús+G'], ['Seleccionar varias capas', 'Ctrl+clic · Mayús+clic en el panel'], ['Sellar visibles', 'Ctrl+Alt+Mayús+E'], ['Rellenar con frontal / fondo / según contenido', 'Alt+Retroceso · Ctrl+Retroceso · Mayús+F5'],
      ['Niveles · Curvas · Tono/Sat · Invertir', 'Ctrl+L · Ctrl+M · Ctrl+U · Ctrl+I'], ['Repetir último filtro', 'Ctrl+Alt+F'], ['Licuar · Camera Raw', 'Ctrl+Mayús+X · Ctrl+Mayús+A'], ['Origen del tampón o corrector', 'Alt+clic'], ['Línea recta al pintar', 'Mayús+clic'], ['Guías', 'Arrastra desde las reglas (Ctrl+R)']];
    dialog({ title: 'Atajos de teclado', wide: true, html: `<table class="keys">${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`, fields: [], okLabel: 'Cerrar', noCancel: true });
  }
  const toHex = c => { const { r, g, b } = Utils.parseColor(c); return '#' + Utils.rgbToHex(r, g, b); };

  // ── Teclado ───────────────────────────────────────────────────────────────
  function initKeyboard() {
    document.addEventListener('keydown', e => {
      Canvas.onKeyDown(e);
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || Adjust.isOpen() || topModal()) return;
      const k = e.key, K = k.length === 1 ? k.toLowerCase() : k, ctrl = e.ctrlKey || e.metaKey;
      const go = (a) => { e.preventDefault(); handleAction(a); };
      if (ctrl) {
        if (e.shiftKey && e.altKey) { if (K === 'w') return go('exportAs'); if (K === 'l') return go('ins:autoContrast'); if (K === 'e') return go('stampVisible'); if (K === 'b') return go('adj:blackWhite'); }
        if (e.altKey) { if (K === 'i') return go('imageSize'); if (K === 'c') return go('canvasSize'); if (K === 'g') return go('clip'); if (K === 'z') return go('undo'); if (K === 'f') return go('repeatFilter'); if (K === 'r') return go('refine'); }
        if (e.shiftKey) {
          const m = { z: 'redo', c: 'copyMerged', v: 'pasteInPlace', i: 'selInvert', d: 'reselect', n: 'newLayer', j: 'viaCut', l: 'ins:autoTone', b: 'ins:autoColor', u: 'ins:desaturate', e: 'mergeVisible', s: 'savePSD', p: 'place', g: 'ungroup', t: 'transformAgain', x: 'liquify', a: 'adj:cameraRaw', f: 'fade', h: 'toggleExtras', w: 'closeDoc', ']': 'arr:front', '}': 'arr:front', '[': 'arr:back', '{': 'arr:back' };
          if (m[K]) return go(m[K]);
        }
        if (K === 'v') return; // lo atiende el evento «paste» (Docs), que ve el portapapeles del sistema
        const m = { z: 'undo', y: 'redo', x: 'cut', c: 'copy', v: 'paste', a: 'selAll', d: 'deselect', t: 'freeTransform', j: 'viaCopy', e: 'mergeDown', l: 'adj:levels', m: 'adj:curves', u: 'adj:hueSat', b: 'adj:colorBalance', i: 'ins:invert', n: 'new', o: 'open', s: 'saveProject', r: 'toggleRulers', "'": 'toggleGrid', '+': 'zoomIn', '=': 'zoomIn', '-': 'zoomOut', g: 'group', h: 'toggleExtras', p: 'print', ';': 'toggleGuides', '0': 'zoomFit', '1': 'zoom100', ']': 'arr:up', '[': 'arr:down' };
        if (k === 'Backspace') { e.preventDefault(); return Tools.fillWith('bg'); }
        if (m[K]) return go(m[K]);
        return;
      }
      if (e.altKey && k === 'Backspace') { e.preventDefault(); return Tools.fillWith('fg'); }
      if (k === 'Escape') { if (!Tools.cancel()) Selection.has() && null; return; }
      if (k === 'Enter') { if (Tools.confirm()) e.preventDefault(); return; }
      if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); if (Paths.TOOLS.includes(Tools.getTool()) && Paths.deleteSelected()) return; return handleAction('delete'); }
      if (k === 'F1') return go('shortcuts');
      if (k === 'F5' && e.shiftKey) return go('fillDialog');
      if (k === 'F6' && e.shiftKey) return go('mod:feather');
      if (k === 'Tab') return go('togglePanels');
      if (k.startsWith('Arrow') && (Tools.getTool() === 'move' || Tools.isTransforming())) {
        e.preventDefault(); const n = e.shiftKey ? 10 : 1;
        return Tools.nudge(k === 'ArrowLeft' ? -n : k === 'ArrowRight' ? n : 0, k === 'ArrowUp' ? -n : k === 'ArrowDown' ? n : 0);
      }
      if (k === '[' || k === ']' || k === '{' || k === '}') {
        const up = k === ']' || k === '}';
        if (e.shiftKey) setOpt('hardness', Utils.clamp(Tools.opts.hardness + (up ? 25 : -25), 0, 100));
        else { const s = Tools.opts.size, st = s < 10 ? 1 : s < 50 ? 5 : s < 100 ? 10 : 25; setOpt('size', Utils.clamp(s + (up ? st : -st), 1, 1000)); }
        return;
      }
      if (/^[0-9]$/.test(k)) { setOpt(Tools.getTool() === 'gradient' ? 'gradOpacity' : 'opacity', k === '0' ? 100 : +k * 10); return; }
      if (K === 'd') return ColorWheel.resetColors();
      if (K === 'x') return ColorWheel.swapColors();
      if (K === 'q') return go('quickMask');
      if (K === 'f') return go('fullscreen');
      if (K === '/') return go('lockAlpha');
      const letter = k.toUpperCase();
      if (Object.values(TOOLS).some(t => t[1] === letter)) { e.preventDefault(); cycleTool(letter, e.shiftKey); }
    });
    document.addEventListener('keyup', e => Canvas.onKeyUp(e));
  }
  function setOpt(k, v) { Tools.opts[k] = v; document.querySelectorAll(`#optionsbar [data-o="${k}"]`).forEach(el => { el.value = v; }); toast(`${({ size: 'Tamaño', hardness: 'Dureza', opacity: 'Opacidad', gradOpacity: 'Opacidad' })[k]}: ${v}${k === 'size' ? ' px' : ' %'}`, 700); }

  // ── Estado / avisos ───────────────────────────────────────────────────────
  function updateCoords(x, y) { const el = $('status-coords'); if (el) el.textContent = `X ${x}  ·  Y ${y}`; }
  function updateStatus() {
    const t = Tools.getTool(), l = Layers.getActive();
    if ($('status-tool')) $('status-tool').textContent = TOOLS[t]?.[0] || t;
    if ($('status-layer') && l) $('status-layer').textContent = l.name + (Layers.getEditTarget() === 'mask' ? ' · máscara' : '');
    if ($('status-color')) $('status-color').textContent = ColorWheel.getFgColor();
    const b = Selection.has() ? Selection.bounds() : null;
    if ($('status-sel')) $('status-sel').textContent = b ? `Selección ${b.w} × ${b.h}` : '';
  }
  function updateCursorForTool(tool) {
    const paint = Tools.ROUND.includes(tool);
    document.getElementById('main-layout').dataset.cursor = paint ? 'none' : (cursorMap[tool] || 'crosshair');
  }
  let toastTimer;
  function toast(msg, ms = 2200) {
    let t = $('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms);
  }

  function openModal(id) { $(id).classList.remove('hidden'); }
  function closeModal(id) { $(id).classList.add('hidden'); }
  function initModals() {
    document.querySelectorAll('.modal-cancel').forEach(b => b.addEventListener('click', () => b.closest('.modal').classList.add('hidden')));
  }

  return {
    initMenubar, initToolbar, initKeyboard, initModals, dialog, runOp, OPS, editLayer, newFill, topModal, GRAD,
    updateCoords, updateStatus, updateCursorForTool, toast, activateTool, handleAction, setOpt,
    openModal, closeModal, svg, esc, kbd, toHex, TOOLS,
  };
})();

