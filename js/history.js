// ─── Undo / Redo History ───────────────────────────────────────────────────

const History = (() => {

  const MAX_STEPS = 60;
  let steps = [];
  let cursor = -1;

  // light: el paso comparte los píxeles del anterior (cambios de selección)
  function snapshot(label, layerSnapshots, light) {
    layerSnapshots.mask = Selection.capture();
    // Truncate redo branch
    steps = steps.slice(0, cursor + 1);
    steps.push({ label, data: layerSnapshots, light });
    // límite de pasos y de memoria (≈1,2 GB de píxeles)
    const cost = s => s.light ? 0 : s.data.layers.reduce((n, l) => n + l.canvas.width * l.canvas.height * 4 * (l.mask ? 2 : 1), 0);
    let total = steps.reduce((n, s) => n + cost(s), 0);
    while (steps.length > 3 && (steps.length > MAX_STEPS || total > 1.2e9)) total -= cost(steps.shift());
    cursor = steps.length - 1;
    UI.renderHistory();
  }

  function undo() {
    Selection.flush();
    if (cursor <= 0) return null;
    cursor--;
    UI.renderHistory();
    return steps[cursor].data;
  }

  function redo() {
    if (cursor >= steps.length - 1) return null;
    cursor++;
    UI.renderHistory();
    return steps[cursor].data;
  }

  function getSteps()  { return steps; }
  function getCursor() { return cursor; }

  function jumpTo(index) {
    if (index < 0 || index >= steps.length) return null;
    cursor = index;
    UI.renderHistory();
    return steps[cursor].data;
  }

  function current() { return steps[cursor]?.data || null; }
  function getState() { return { steps, cursor }; }
  function setState(s) { steps = s.steps; cursor = s.cursor; UI.renderHistory(); }

  function clear() { steps = []; cursor = -1; UI.renderHistory(); }

  return { snapshot, undo, redo, getSteps, getCursor, jumpTo, clear, current, getState, setState };
})();
