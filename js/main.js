// ─── Application Entry Point ───────────────────────────────────────────────

window.addEventListener('load', () => {

  // ── Init UI subsystems ────────────────────────────────────────────────────
  UI.initPanels();
  UI.initMenubar();
  UI.initActions();
  UI.initToolbar();
  UI.initBrushControls();
  UI.initAdjustments();
  UI.initModals();
  UI.initKeyboard();

  // ── Init default project ──────────────────────────────────────────────────
  Layers.init(800, 600, 'white');
  Canvas.init();
  ColorWheel.init();
  History.snapshot('Estado inicial', Layers.takeSnapshot());

  // ── Canvas pointer events ─────────────────────────────────────────────────
  const overlay = Canvas.getOverlay();
  overlay.addEventListener('pointerdown',  Tools.onPointerDown);
  overlay.addEventListener('pointermove',  Tools.onPointerMove);
  overlay.addEventListener('pointerup',    Tools.onPointerUp);
  overlay.addEventListener('pointerleave', Tools.onPointerUp);
  overlay.setPointerCapture = overlay.setPointerCapture || (() => {});
  overlay.addEventListener('pointerdown', e => {
    try { overlay.setPointerCapture(e.pointerId); } catch (_) {}
  });

  // ── Scroll-wheel zoom ─────────────────────────────────────────────────────
  document.getElementById('canvas-viewport').addEventListener('wheel', Canvas.onWheel, { passive: false });

  // ── Space bar pan: redirect to hand-pan on move ───────────────────────────
  overlay.addEventListener('pointermove', e => {
    if (Canvas.isSpaceHeld() && e.buttons === 1) {
      Canvas.pan(e.movementX, e.movementY);
    }
  });

  // ── Marching ants animation loop ──────────────────────────────────────────
  function antLoop() {
    if (Tools.getSelection && Tools.getSelection()) Tools.animateSelection();
    requestAnimationFrame(antLoop);
  }
  requestAnimationFrame(antLoop);

  // ── Show app after splash ──────────────────────────────────────────────────
  setTimeout(() => {
    document.getElementById('splash').style.display = 'none';
    document.getElementById('app').classList.remove('hidden');
  }, 2600);

  UI.updateStatus();
  UI.renderLayersList();
  UI.renderHistory();

  console.log('%cCreatePhotographer v1.0 — Computación Gráfica', 'color:#a78bfa;font-size:14px;font-weight:bold;');
});
