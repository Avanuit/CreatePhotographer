// ─── Acciones y lotes ──────────────────────────────────────────────────────
// Graba comandos, ajustes, selecciones y trazos; los reproduce y los aplica por lotes.

const Actions = (() => {
  const $ = id => document.getElementById(id), KEY = 'cp.actions', wait = ms => new Promise(r => setTimeout(r, ms));
  const DEFAULTS = [
    { name: 'Blanco y negro cálido', steps: [['op', ['newadj', 'blackWhite', { tint: true }]]] },
    { name: 'Cine: contraste + viñeta', steps: [['cmd', 'stampVisible'], ['adj', { key: 'curves', params: { curves: { rgb: [[0, 8], [64, 52], [190, 204], [255, 250]], r: [[0, 0], [255, 255]], g: [[0, 0], [255, 255]], b: [[0, 18], [255, 238]] } } }], ['adj', { key: 'vignette', params: { amount: -45 } }]] },
    { name: 'Efecto Orton', steps: [['cmd', 'stampVisible'], ['adj', { key: 'gaussianBlur', params: { radius: 14 } }], ['op', ['layer', { blendMode: 'soft-light', opacity: 70 }]]] },
    { name: 'Enfoque por paso alto', steps: [['cmd', 'stampVisible'], ['adj', { key: 'highPass', params: { radius: 2 } }], ['op', ['layer', { blendMode: 'overlay' }]]] },
    { name: 'Web: 1600 px y enfocar', steps: [['cmd', 'flatten'], ['op', ['fit', 1600]], ['adj', { key: 'unsharpMask', params: { amount: 60, radius: 0.8 } }]] },
  ];
  let list = DEFAULTS, cur = 0, recording = false, playing = false;
  try { list = JSON.parse(localStorage.getItem(KEY)) || DEFAULTS; } catch (_) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (_) { UI.toast('No hay espacio para guardar la acción en este navegador'); } };

  function rec(type, data) { if (!recording || playing) return; list[cur].steps.push(JSON.parse(JSON.stringify([type, data]))); save(); render(); }
  const label = ([t, d]) => t === 'cmd' ? ({ stampVisible: 'Sellar visibles', flatten: 'Acoplar', selAll: 'Seleccionar todo', deselect: 'Deseleccionar', newLayer: 'Nueva capa', dupLayer: 'Duplicar capa' }[d] || d) : t === 'adj' ? Adjust.defOf(d.key)?.title || d.key : t === 'sel' ? 'Selección: ' + d[0] : t === 'stroke' ? 'Trazo: ' + (UI.TOOLS[d.tool]?.[0] || d.tool) : ({ newadj: 'Capa de ajuste: ' + (Adjust.defOf(d[1])?.title || ''), fit: `Ajustar a ${d[1]} px`, layer: 'Opciones de capa', style: 'Estilo de capa', resample: 'Tamaño de imagen', resize: 'Tamaño de lienzo', fill: 'Rellenar', strokeSel: 'Contornear', rotate: 'Rotar', modSel: 'Modificar selección', gen: 'Capa de relleno', colorRange: 'Gama de colores' }[d[0]] || d[0]);

  function step([type, d]) {
    if (type === 'cmd') return UI.handleAction(d); if (type === 'op') return UI.OPS[d[0]](...d.slice(1)); if (type === 'sel') return Selection[d[0]](...d.slice(1));
    if (type === 'adj') { const l = Layers.getActive(); if (l.adj?.key === d.key) { l.adj.params = Adjust.defaults(d.key, d.params); Canvas.composite(); return Layers.commit(Adjust.defOf(d.key).title); } if (!Adjust.apply(d.key, d.params)) throw new Error('capa'); return; }
    if (type === 'stroke') { if (!d.pts.length || !Brush.begin(Tools.kindOf(d.tool), d.pts[0].x, d.pts[0].y, { ...d.opts, color: d.color })) return; d.pts.slice(1).forEach(p => Brush.move(p.x, p.y, p.p ?? 1)); const n = Brush.end(); Canvas.composite(); if (n) Layers.commit(n); }
  }
  async function play(a = list[cur], quiet) {
    if (!a || playing) return false; playing = true; $('actions-panel')?.classList.add('busy');
    try { for (const s of a.steps) { step(s); await wait(70); } if (!quiet) UI.toast(`Acción «${a.name}» aplicada`); return true; } catch (e) { console.error(e); if (!quiet) UI.toast('La acción se detuvo: un paso no se puede aplicar a esta capa', 3500); return false; } finally { playing = false; $('actions-panel')?.classList.remove('busy'); }
  }

  function render() {
    const box = $('actions-list'); if (!box) return;
    box.innerHTML = list.map((a, i) => `<div class="act-item${i === cur ? ' on' : ''}" data-i="${i}"><b>${UI.esc(a.name)}</b><small>${a.steps.length} paso${a.steps.length === 1 ? '' : 's'}</small></div>${i === cur ? a.steps.map((s, k) => `<div class="act-step" data-s="${k}"><span>${UI.esc(label(s))}</span><button title="Quitar paso">${UI.svg('x', 'sm')}</button></div>`).join('') : ''}`).join('');
    const r = $('actions-tools').querySelector('[data-k=rec]'); r.classList.toggle('rec', recording); r.innerHTML = UI.svg(recording ? 'stop' : 'rec'); r.title = recording ? 'Detener grabación' : 'Grabar en la acción elegida';
  }
  function init() {
    $('actions-tools').innerHTML = [['rec', 'rec', ''], ['play', 'play', 'Reproducir'], ['new', 'plus', 'Nueva acción'], ['batch', 'folder', 'Lote…'], ['exp', 'merge', 'Exportar / importar'], ['del', 'trash', 'Eliminar acción']].map(([k, i, t]) => `<button data-k="${k}" title="${t}">${UI.svg(i)}</button>`).join('');
    $('actions-tools').addEventListener('click', e => {
      const k = e.target.closest('button')?.dataset.k; if (!k) return; if (k === 'rec') { if (!list.length) return newAction(true); recording = !recording; UI.toast(recording ? `Grabando «${list[cur].name}»` : 'Grabación detenida'); render(); }
      if (k === 'play') { recording = false; render(); play(); } if (k === 'new') newAction(); if (k === 'batch') batchDialog(); if (k === 'del' && list.length) { list = list.filter((_, i) => i !== cur); cur = Math.max(0, cur - 1); recording = false; save(); render(); }
      if (k === 'exp') UI.popMenu(e.target.closest('button'), [['Exportar acciones (.json)', 'e'], ['Importar acciones…', 'i'], ['Restaurar las iniciales', 'r']], a => { if (a === 'e') Canvas.download(new Blob([JSON.stringify(list, null, 1)], { type: 'application/json' }), 'acciones.json'); if (a === 'r') { list = [...list, ...DEFAULTS.filter(d => !list.some(l => l.name === d.name))]; save(); render(); } if (a === 'i') Docs.ask('.json,application/json', false, async ([f]) => { try { const j = JSON.parse(await f.text()); if (!Array.isArray(j) || !j.every(x => typeof x.name === 'string' && Array.isArray(x.steps))) throw 0; list = [...list, ...j]; save(); render(); } catch (_) { UI.toast('Ese archivo no contiene acciones'); } }); });
    });
    $('actions-list').addEventListener('click', e => { const i = e.target.closest('[data-i]'), s = e.target.closest('[data-s]'); if (i) { if (recording && +i.dataset.i !== cur) recording = false; cur = +i.dataset.i; render(); } else if (s && e.target.closest('button')) { list[cur].steps.splice(+s.dataset.s, 1); save(); render(); } });
    $('actions-list').addEventListener('dblclick', e => { const i = e.target.closest('[data-i]'); if (i) UI.dialog({ title: 'Nombre de la acción', fields: [{ id: 'n', label: 'Nombre', type: 'text', value: list[cur].name }], ok: v => { if (v.n) list[cur].name = v.n; save(); render(); } }); }); render();
  }
  function newAction() { UI.dialog({ title: 'Nueva acción', fields: [{ id: 'n', label: 'Nombre', type: 'text', value: 'Acción ' + (list.length + 1) }], okLabel: 'Grabar', ok: v => { list = [...list, { name: v.n || 'Acción', steps: [] }]; cur = list.length - 1; recording = true; save(); render(); UI.showPanel('actions'); } }); }

  // abre cada archivo, aplica la acción y devuelve un .zip
  function batchDialog() {
    if (!list.length) return UI.toast('Crea antes una acción');
    UI.dialog({ title: 'Lote', note: 'Aplica una acción a muchas imágenes y las descarga juntas en un .zip.', fields: [{ id: 'a', label: 'Acción', type: 'select', options: list.map((a, i) => [String(i), a.name]), value: String(cur) }, { id: 'f', label: 'Formato', type: 'select', options: [['jpeg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP'], ['tiff', 'TIFF']], value: 'jpeg' }, { id: 'q', label: 'Calidad', type: 'range', min: 10, max: 100, value: 90 }, { id: 'x', label: 'Sufijo', type: 'text', value: '' }], okLabel: 'Elegir imágenes…', ok: v => Docs.ask('image/*,.psd,.tif,.tiff', true, files => batch(list[+v.a], files, v.f, +v.q / 100, v.x)) });
  }
  async function batch(a, files, f, q, suffix = '') {
    const out = [], bad = []; for (const [i, file] of files.entries()) { UI.toast(`Lote: ${i + 1} de ${files.length}…`, 60000); const n = Docs.getList().length; await Docs.open(file); const d = Docs.current(); if (Docs.getList().length === n && d.name !== file.name.replace(/\.[^.]+$/, '')) { bad.push(file.name); continue; } if (await play(a, true)) out.push({ name: `${d.name}${suffix}.${Docs.ext(f)}`, data: new Uint8Array(await (await Docs.encode(Canvas.flattenedCanvas(), f, q)).arrayBuffer()) }); else bad.push(file.name); Docs.close(Docs.getList().indexOf(d), true); }
    if (out.length) Canvas.download(Formats.zip(out), 'lote.zip'); UI.toast(`Lote terminado: ${out.length} archivo${out.length === 1 ? '' : 's'}${bad.length ? ` · fallaron ${bad.join(', ')}` : ''}`, 5000); return out;
  }
  return { rec, play, batch, batchDialog, init, render, getList: () => list, isPlaying: () => playing };
})();
