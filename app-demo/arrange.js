// BLOC Planner 1.0.4: line boxes up, like Arrange in Microsoft Access.
//   - Shift-click (or Cmd/Ctrl-click) boxes to select several. The first box you picked is the guide (solid blue ring);
//     the others get a dashed ring. Drag any of them, or use the arrow keys, and they move together. Delete removes them all.
//   - Properties then shows "Arrange": Line up in a row, Line up tops / middles / bottoms / lefts / centers / rights,
//     Same width / height / size and Same look (all match the guide box), Space evenly across / down.
//   - With one button selected: "Fit into the button row" sizes it like the page's other buttons and slots it into their row.
// Each action is one undo step. Afterwards each box can still be moved or resized on its own.
(() => {
  let group = [];   // extra selected widget ids (the guide is appState.selectedWidgetId)
  const GAP = 6;

  const page = () => getActivePage();
  const byId = (id) => (page() ? page().widgets.find(w => w.id === id) : null);
  const primary = () => getSelectedWidget();
  const members = () => { const p = primary(); if (!p) return []; return [p, ...group.map(byId).filter(Boolean)]; };
  const clearGroup = () => { group = []; };
  const isNav = (w) => w && w.type === 'navtab' && !!w.targetPageId;

  // ---- selection ----
  function toggle(id) {
    if (appState.previewLinks) return false;
    const p = primary();
    if (!p) { selectWidget(id); return true; }
    if (id === p.id) {                       // shift-click the guide: hand the guide role to the next box, or deselect
      if (group.length) { const next = group.shift(); appState.selectedWidgetId = next; }
      else appState.selectedWidgetId = null;
    } else if (group.includes(id)) group = group.filter(g => g !== id);
    else group.push(id);
    renderCanvas(); renderInspector();
    return true;
  }
  function groupOrigins(draggedId) {
    const all = members(); if (all.length < 2 || !all.some(w => w.id === draggedId)) return [];
    return all.filter(w => w.id !== draggedId).map(w => ({ w, x: w.x, y: w.y }));
  }

  const _selectWidget = selectWidget;
  selectWidget = function (id) { if (group.includes(id)) return; if (!(primary() && primary().id === id)) clearGroup(); return _selectWidget(id); };
  const _selectPage = selectPage;
  selectPage = function (id) { clearGroup(); return _selectPage(id); };

  const _renderCanvas = renderCanvas;
  renderCanvas = function () {
    const r = _renderCanvas.apply(this, arguments);
    if (!primary()) clearGroup();
    group = group.filter(id => byId(id));
    if (!appState.previewLinks) group.forEach(id => {
      const el = document.querySelector(`#plannerCanvas [data-widget-id="${id}"]`);
      if (el) { el.style.outline = '2px dashed #38bdf8'; el.style.outlineOffset = '2px'; el.style.zIndex = '29'; }
    });
    return r;
  };

  // ---- actions ----
  function act(fn, msg, noUndo) {
    const all = members(); if (!all.length) return;
    if (!noUndo) pushUndoSnapshot(); fn(all, all[0]);
    const W = appState.width, H = appState.height;
    all.forEach(w => { w.width = Math.max(12, Math.round(w.width)); w.height = Math.max(12, Math.round(w.height)); w.x = Math.round(Math.max(0, Math.min(W - w.width, w.x))); w.y = Math.round(Math.max(0, Math.min(H - w.height, w.y))); });
    renderCanvas(); renderInspector(); if (typeof flushAutosaveNow === 'function') flushAutosaveNow();
    if (msg && typeof showToast === 'function') showToast(msg);
  }
  const SIZE_LOOK = ['fontSize', 'cornerRadius', 'align'];
  const LOOK = ['bgColor', 'bgColorOpacity', 'textColor', 'borderColor', 'borderWidth', 'borderStyle', 'cornerRadius', 'depth', 'shadowOn', 'shadowOffset', 'shadowBlur', 'fontSize', 'headingFont', 'align', 'opacity'];
  const copyKeys = (from, to, keys) => keys.forEach(k => { if (from[k] !== undefined) to[k] = JSON.parse(JSON.stringify(from[k])); });

  const A = {
    row: () => act((all, g) => {
      const rest = all.slice(1).sort((a, b) => a.x - b.x);
      const order = [...all].sort((a, b) => a.x - b.x);
      const start = Math.min(...all.map(w => w.x));
      rest.forEach(w => { w.width = g.width; w.height = g.height; w.y = g.y; copyKeys(g, w, SIZE_LOOK); });
      let x = start; order.forEach(w => { w.y = g.y; w.x = x; x += w.width + GAP; });
      // If the row runs off the page, fit it back by shrinking all boxes equally.
      const over = x - GAP - (appState.width - 16);
      if (over > 0) { const each = Math.ceil(over / order.length); x = start; order.forEach(w => { w.width = Math.max(24, w.width - each); w.x = x; x += w.width + GAP; }); }
    }, 'Lined up in a row'),
    top: () => act((all, g) => all.forEach(w => { w.y = g.y; }), 'Tops lined up'),
    middle: () => act((all, g) => all.forEach(w => { w.y = g.y + g.height / 2 - w.height / 2; }), 'Middles lined up'),
    bottom: () => act((all, g) => all.forEach(w => { w.y = g.y + g.height - w.height; }), 'Bottoms lined up'),
    left: () => act((all, g) => all.forEach(w => { w.x = g.x; }), 'Left edges lined up'),
    center: () => act((all, g) => all.forEach(w => { w.x = g.x + g.width / 2 - w.width / 2; }), 'Centers lined up'),
    right: () => act((all, g) => all.forEach(w => { w.x = g.x + g.width - w.width; }), 'Right edges lined up'),
    width: () => act((all, g) => all.forEach(w => { w.width = g.width; }), 'Same width'),
    height: () => act((all, g) => all.forEach(w => { w.height = g.height; }), 'Same height'),
    size: () => act((all, g) => all.forEach(w => { w.width = g.width; w.height = g.height; }), 'Same size'),
    look: () => act((all, g) => all.slice(1).forEach(w => copyKeys(g, w, LOOK)), 'Same look'),
    spaceX: () => act((all) => {
      if (all.length < 3) return; const o = [...all].sort((a, b) => a.x - b.x);
      const span = o[o.length - 1].x + o[o.length - 1].width - o[0].x, used = o.reduce((s, w) => s + w.width, 0), gap = (span - used) / (o.length - 1);
      let x = o[0].x; o.forEach(w => { w.x = x; x += w.width + gap; });
    }, 'Spaced evenly across'),
    spaceY: () => act((all) => {
      if (all.length < 3) return; const o = [...all].sort((a, b) => a.y - b.y);
      const span = o[o.length - 1].y + o[o.length - 1].height - o[0].y, used = o.reduce((s, w) => s + w.height, 0), gap = (span - used) / (o.length - 1);
      let y = o[0].y; o.forEach(w => { w.y = y; y += w.height + gap; });
    }, 'Spaced evenly down'),
    // One button: size it like the page's other buttons and put it in their row.
    fitRow: (auto) => {
      const b = primary(); if (!b) return false;
      const others = page().widgets.filter(w => w !== b && isNav(w) && (!auto || w.y < appState.height * 0.14));
      if (!others.length) { if (!auto) showToast('No other buttons on this page to match'); return false; }
      // the row = buttons sharing the most common top edge, nearest to this button when tied
      const rows = new Map(); others.forEach(w => { const k = Math.round(w.y / 4) * 4; (rows.get(k) || rows.set(k, []).get(k)).push(w); });
      const row = [...rows.values()].sort((a, b2) => b2.length - a.length || Math.abs(a[0].y - b.y) - Math.abs(b2[0].y - b.y))[0].sort((a, c) => a.x - c.x);
      const ref = row[row.length - 1], left = row[0], right = row[row.length - 1];
      if (Math.abs(b.y - ref.y) < 2 && b.height === ref.height && b.x > left.x - b.width - GAP - 2 && b.x < right.x + right.width + GAP + 2) { if (!auto) showToast('Already in the button row'); return false; }
      const need = ref.width + GAP;
      const fitsRight = right.x + right.width + need <= appState.width - 36 + 1;
      const header = page().widgets.filter(w => w.type === 'navtab' && !w.targetPageId && w !== b && Math.abs(w.y - ref.y) < 6 && w.x + w.width <= left.x + 1)
        .sort((a, c) => (c.x + c.width) - (a.x + a.width))[0];
      if (!fitsRight && (header ? header.width - need < 120 : left.x - need < 36)) { if (!auto) showToast('No room left in the button row'); return false; }
      act(() => {
        b.width = ref.width; b.height = ref.height; b.y = ref.y; copyKeys(ref, b, ['fontSize', 'cornerRadius', 'align', 'borderWidth', 'borderStyle', 'borderColor', 'depth', 'shadowOn', 'shadowOffset', 'shadowBlur', 'textColor', 'headingFont']);
        if (fitsRight) { b.x = right.x + right.width + GAP; return; }
        // no room on the right: slide the row left to make room, shrinking the header bar beside it if there is one
        row.forEach(w => { w.x -= need; });
        if (header) header.width = Math.max(80, header.width - need);
        b.x = right.x + right.width + GAP;
      }, auto ? 'Added to the button row. Drag it anywhere, or Undo to place it freely' : 'Fitted into the button row');
      return true;
    }
  };

  // A Home / Prev / Next / Section button added to a page that already has a top button row joins that row.
  const _addPreset = addPresetNavButton;
  addPresetNavButton = function () { const r = _addPreset.apply(this, arguments); if (primary() && isNav(primary())) A.fitRow(true); return r; };

  // ---- Properties panel ----
  const btn = (k, label, title) => `<button type="button" data-arr="${k}" title="${title || label}" class="min-h-[36px] px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-semibold">${label}</button>`;
  function panelHtml(n) {
    return `<div id="arrangePanel" class="mb-3 p-3 rounded-lg border border-sky-500/50 bg-sky-950/40 text-xs">
      <div class="flex items-center justify-between mb-1"><span class="text-[11px] font-semibold uppercase tracking-wider text-sky-300">Arrange ${n} boxes</span>
        <button type="button" data-arr="clear" class="text-[11px] text-slate-300 hover:text-slate-200">Unselect</button></div>
      <p class="text-[11px] text-slate-300 mb-2">They match the box you picked first (solid ring). Shift-click to add or remove boxes.</p>
      <button type="button" data-arr="row" class="w-full min-h-[40px] mb-2 rounded bg-sky-600 hover:bg-sky-500 text-white text-[12px] font-semibold">Line up in a row, same size</button>
      <div class="text-[10px] uppercase tracking-wider text-slate-300 mb-1">Line up</div>
      <div class="grid grid-cols-3 gap-1 mb-2">${btn('top', 'Tops')}${btn('middle', 'Middles')}${btn('bottom', 'Bottoms')}${btn('left', 'Lefts')}${btn('center', 'Centers')}${btn('right', 'Rights')}</div>
      <div class="text-[10px] uppercase tracking-wider text-slate-300 mb-1">Same as the first box</div>
      <div class="grid grid-cols-4 gap-1 mb-2">${btn('width', 'Width')}${btn('height', 'Height')}${btn('size', 'Size')}${btn('look', 'Look', 'Same colors, border, corners and font')}</div>
      <div class="text-[10px] uppercase tracking-wider text-slate-300 mb-1">Space evenly ${n < 3 ? '(pick 3 or more)' : ''}</div>
      <div class="grid grid-cols-2 gap-1">${btn('spaceX', 'Across ↔')}${btn('spaceY', 'Down ↕')}</div>
    </div>`;
  }
  function fitHtml() {
    return `<div id="arrangePanel" class="mb-3 p-3 rounded-lg border border-slate-700 bg-slate-900/60 text-xs">
      <button type="button" data-arr="fitRow" class="w-full min-h-[40px] rounded bg-sky-600 hover:bg-sky-500 text-white text-[12px] font-semibold">Fit into the button row</button>
      <p class="text-[11px] text-slate-300 mt-1.5">Makes this button the same size as the page's other buttons and lines it up with them. Shift-click more boxes to line up several at once.</p>
    </div>`;
  }
  const _renderInspector = renderInspector;
  renderInspector = function () {
    const r = _renderInspector.apply(this, arguments);
    const body = document.getElementById('inspectorContent'), p = primary();
    if (body && p && !appState.previewLinks) {
      const n = members().length;
      const others = n < 2 && isNav(p) && page().widgets.some(w => w !== p && isNav(w));
      if (n >= 2 || others) { body.insertAdjacentHTML('afterbegin', n >= 2 ? panelHtml(n) : fitHtml()); }
    }
    return r;
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#arrangePanel [data-arr]'); if (!b) return;
    const k = b.dataset.arr;
    if (k === 'clear') { clearGroup(); renderCanvas(); renderInspector(); return; }
    if (A[k]) A[k]();
  });

  // ---- keys: arrows move the whole group, Delete removes it, Escape unselects the extras ----
  document.addEventListener('keydown', (e) => {
    if (group.length === 0 || !primary()) return;
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector('.bloc-modal:not(.hidden), #blocColorPicker')) return;
    const all = members(); const step = e.shiftKey ? 10 : 1;
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (mv) { e.preventDefault(); e.stopImmediatePropagation(); pushUndoSnapshot();
      all.forEach(w => { w.x = Math.max(0, Math.min(appState.width - w.width, w.x + mv[0])); w.y = Math.max(0, Math.min(appState.height - w.height, w.y + mv[1])); });
      renderCanvas(); renderInspector(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); pushUndoSnapshot();
      const ids = new Set(all.map(w => w.id)); page().widgets = page().widgets.filter(w => !ids.has(w.id)); clearGroup(); appState.selectedWidgetId = null;
      renderCanvas(); renderInspector(); showToast(`Removed ${ids.size} boxes`); return; }
    if (e.key === 'Escape') { clearGroup(); renderCanvas(); renderInspector(); }
  }, true);

  window.BlocArrange = { toggle, groupOrigins, clear: clearGroup, members, actions: A };
})();
