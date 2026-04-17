// ─── Undo / Redo History ───────────────────────────────────────────────────

const History = (() => {

  const MAX_STEPS = 40;
  let steps = [];
  let cursor = -1;

  function snapshot(label, layerSnapshots) {
    // Truncate redo branch
    steps = steps.slice(0, cursor + 1);
    steps.push({ label, data: layerSnapshots });
    if (steps.length > MAX_STEPS) steps.shift();
    cursor = steps.length - 1;
    UI.renderHistory();
  }

  function undo() {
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

  function clear() { steps = []; cursor = -1; UI.renderHistory(); }

  return { snapshot, undo, redo, getSteps, getCursor, jumpTo, clear };
})();
