// ─── Application Entry Point ───────────────────────────────────────────────

window.addEventListener('load', () => {
  UI.initMenubar();
  UI.initToolbar();
  UI.initLayersPanel();
  UI.initPanels();
  UI.initProps();
  UI.initSwatches();
  UI.initModals();
  UI.initKeyboard();
  const pb = document.getElementById('panels-btn'); pb.innerHTML = UI.svg('dup'); pb.addEventListener('click', () => UI.handleAction('togglePanels'));
  if (innerWidth <= 860) document.body.classList.add('panels-hidden');
  Docs.init();
  Actions.init();

  Selection.reset(800, 600);
  Layers.init(800, 600, 'white');
  Canvas.init();
  ColorWheel.init();
  ColorWheel.resetColors();
  Docs.create('Sin título', () => {}, 'Nuevo');
  UI.renderOptions('move');

  // ── Eventos del lienzo ────────────────────────────────────────────────────
  const viewport = Canvas.getViewport();
  viewport.addEventListener('pointerdown', e => {
    if (e.target.closest('.text-editor')) return;
    if (/INPUT|SELECT/.test(document.activeElement?.tagName)) document.activeElement.blur();
    try { viewport.setPointerCapture(e.pointerId); } catch (_) {}
    Tools.onPointerDown(e);
  });
  viewport.addEventListener('pointermove', Tools.onPointerMove);
  viewport.addEventListener('pointerup', Tools.onPointerUp);
  viewport.addEventListener('pointercancel', Tools.onPointerUp);
  viewport.addEventListener('pointerleave', () => Canvas.setPointer(-1, -1, false));
  viewport.addEventListener('dblclick', Tools.onDblClick);
  viewport.addEventListener('wheel', Canvas.onWheel, { passive: false });
  viewport.addEventListener('contextmenu', e => e.preventDefault());

  // ── Guías: se arrastran desde las reglas ──────────────────────────────────
  [['ruler-h', 'h'], ['ruler-v', 'v']].forEach(([id, axis]) => document.getElementById(id).addEventListener('pointerdown', e => {
    e.preventDefault(); Guides.startNew(axis);
    const at = ev => { const r = Canvas.getOverlay().getBoundingClientRect(), z = Canvas.getZoom(), v = viewport.getBoundingClientRect(), inside = axis === 'h' ? ev.clientY >= v.top : ev.clientX >= v.left; Guides.drag(inside ? { x: (ev.clientX - r.left) / z, y: (ev.clientY - r.top) / z } : { x: -1, y: -1 }); };
    const up = ev => { at(ev); removeEventListener('pointermove', at); removeEventListener('pointerup', up); Guides.drop(); };
    addEventListener('pointermove', at); addEventListener('pointerup', up);
  }));

  // ── Bucle de superposición (hormigas, cursor de pincel, guías) ────────────
  (function loop() { Canvas.renderOverlay(); requestAnimationFrame(loop); })();

  setTimeout(() => {
    document.getElementById('splash').style.display = 'none';
    document.getElementById('app').classList.remove('hidden');
    Canvas.zoomFit();
    UI.updateHistogram();
  }, 2400);

  window.addEventListener('resize', () => UI.updateHistogram());
  window.addEventListener('beforeunload', e => { if (Docs.anyDirty()) { e.preventDefault(); e.returnValue = ''; } });
});
